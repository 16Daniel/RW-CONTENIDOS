using DigitalSignagePWeb.Models;
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Valida archivos multimedia contra el estándar técnico
    /// configurado en SQL Server, sin modificar su contenido.
    /// </summary>
    public sealed class MultimediaValidationService
    {
        private readonly MultimediaMetadataService _metadataService;
        private readonly MultimediaAudioService _audioService;

        private readonly Dictionary<int, MultimediaTechnicalConfiguration>
            _configuraciones;

        /// <summary>
        /// Inicializa el servicio con las configuraciones vigentes.
        /// </summary>
        public MultimediaValidationService(MultimediaMetadataService metadataService, MultimediaAudioService audioService, IEnumerable<MultimediaTechnicalConfiguration> configuraciones)
        {
            _metadataService = metadataService ?? throw new ArgumentNullException(nameof(metadataService));

            _audioService = audioService ?? throw new ArgumentNullException(nameof(audioService));

            if (configuraciones == null)
            {
                throw new ArgumentNullException(nameof(configuraciones));
            }

            _configuraciones = new Dictionary<int, MultimediaTechnicalConfiguration>();

            foreach (var configuracion in configuraciones)
            {
                if (configuracion == null || !configuracion.Habilitado || !configuracion.Vigente)
                {
                    throw new InvalidDataException(
                        "Se recibió una configuración multimedia inválida.");
                }

                _configuraciones.Add(configuracion.IdTipoArchivo, configuracion);
            }
        }

        #region Validación principal

        /// <summary>
        /// Ejecuta las validaciones técnicas y de sonoridad.
        /// Omite el análisis de audio cuando el archivo ya presenta
        /// incumplimientos técnicos.
        /// </summary>
        /// <param name="rutaArchivo">Ruta física del archivo.</param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <returns>Resultado detallado de la validación.</returns>
        public async Task<MultimediaValidationResult> ValidarArchivoAsync(string rutaArchivo, CancellationToken cancellationToken = default(CancellationToken))
        {
            cancellationToken.ThrowIfCancellationRequested();

            var metadata = await _metadataService.ObtenerMetadataAsync(rutaArchivo, cancellationToken).ConfigureAwait(false);

            int idTipoArchivo = ObtenerIdTipoArchivo(metadata.TipoArchivo);

            if (!_configuraciones.TryGetValue(idTipoArchivo, out var configuracion))
            {
                throw new InvalidDataException(
                    $"No existe configuración vigente para {metadata.TipoArchivo}.");
            }

            var resultado = new MultimediaValidationResult
            {
                NombreArchivo = Path.GetFileName(rutaArchivo),
                IdConfiguracionMultimedia = configuracion.IdConfiguracionMultimedia,
                VersionEstandar = configuracion.VersionEstandar,
                Metadata = metadata
            };

            // Validaciones técnicas de bajo costo.
            ValidarConfiguracionGeneral(resultado, configuracion);
            ValidarStreams(resultado, configuracion);

            switch (metadata.TipoArchivo)
            {
                case "VIDEO":
                    ValidarVideo(resultado, configuracion);
                    break;

                case "IMAGEN":
                    ValidarImagen(resultado, configuracion);
                    break;
            }

            ValidarAudio(resultado, configuracion);

            bool analizarSonoridad = metadata.TieneAudio && (configuracion.ValidarSonoridadMinima || configuracion.ValidarSonoridadMaxima || configuracion.ValidarPicoVerdaderoMinimo || configuracion.ValidarPicoVerdaderoMaximo);

            // Evitar procesos costosos en archivos incompatibles.
            if (resultado.TotalErrores > 0)
            {
                if (analizarSonoridad)
                {
                    resultado.ValidacionesOmitidas.Add(
                        "Sonoridad y pico verdadero: análisis omitido " +
                        "por incumplimientos técnicos previos.");
                }

                resultado.ValidacionCompleta = false;

                return resultado;
            }

            // Analizar el audio sin modificar el archivo original.
            if (analizarSonoridad)
            {
                resultado.AnalisisAudio = await _audioService.AnalizarAudioAsync(rutaArchivo, configuracion, cancellationToken).ConfigureAwait(false);

                ValidarSonoridad(resultado, configuracion);
            }

            resultado.ValidacionCompleta = resultado.ValidacionesOmitidas.Count == 0;

            return resultado;
        }

        #endregion

        #region Configuración general

        /// <summary>
        /// Verifica que la extensión y el tamaño del archivo
        /// cumplan la configuración multimedia vigente.
        /// Se ejecuta antes de almacenar y analizar el contenido.
        /// </summary>
        /// <param name="extension">Extensión del archivo sin punto.</param>
        /// <param name="tamanioBytes">Tamaño del archivo en bytes.</param>
        /// <exception cref="InvalidDataException">
        /// El formato no está autorizado, tiene configuraciones
        /// ambiguas o supera el tamaño permitido.
        /// </exception>
        public void ValidarFormatoCarga(string extension, long tamanioBytes)
        {
            if (string.IsNullOrWhiteSpace(extension))
            {
                throw new InvalidDataException(
                    "La extensión del archivo es obligatoria.");
            }

            extension = extension.Trim().TrimStart('.').ToLowerInvariant();

            MultimediaTechnicalConfiguration configuracionFormato = null;

            // Identificar la configuración vigente correspondiente.
            foreach (var configuracion in _configuraciones.Values)
            {
                foreach (string formato in configuracion.FormatosPermitidos.Split(','))
                {
                    string formatoPermitido = formato.Trim().TrimStart('.');

                    if (!string.Equals(formatoPermitido, extension, StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }

                    if (configuracionFormato != null && configuracionFormato.IdTipoArchivo != configuracion.IdTipoArchivo)
                    {
                        throw new InvalidDataException(
                            $"La extensión '{extension}' está configurada " +
                            "en más de un tipo multimedia.");
                    }

                    configuracionFormato = configuracion;

                    break;
                }
            }

            // Rechazar formatos no autorizados por el estándar vigente.
            if (configuracionFormato == null)
            {
                throw new InvalidDataException(
                    $"La extensión '{extension}' no está autorizada " +
                    "por la configuración multimedia vigente.");
            }

            // Validar el tamaño antes de escribir el archivo temporal.
            if (tamanioBytes <= 0)
            {
                throw new InvalidDataException(
                    "El archivo está vacío.");
            }

            if (configuracionFormato.TamanioMaximoBytes.HasValue && tamanioBytes > configuracionFormato.TamanioMaximoBytes.Value)
            {
                throw new InvalidDataException(
                    $"El archivo supera el tamaño máximo permitido de " +
                    $"{configuracionFormato.TamanioMaximoBytes.Value:N0} bytes.");
            }
        }

        /// <summary>
        /// Valida formato, tamaño y duración del archivo.
        /// </summary>
        private static void ValidarConfiguracionGeneral(MultimediaValidationResult resultado, MultimediaTechnicalConfiguration configuracion)
        {
            var metadata = resultado.Metadata;

            ValidarLista(
                resultado, "Archivo", "Formato",
                Path.GetExtension(resultado.NombreArchivo)
                    .TrimStart('.')
                    .ToLowerInvariant(),
                configuracion.FormatosPermitidos,
                true);

            ValidarRango(
                resultado, "Archivo", "Tamaño",
                metadata.TamanioBytes,
                1, configuracion.TamanioMaximoBytes,
                true, configuracion.TamanioMaximoBytes.HasValue,
                "bytes");

            if (metadata.TipoArchivo != "IMAGEN")
            {
                ValidarPositivo(
                    resultado, "Archivo", "Duración",
                    metadata.DuracionSegundos, "segundos");

                ValidarRango(
                    resultado, "Archivo", "Duración",
                    metadata.DuracionSegundos,
                    configuracion.DuracionMinimaSegundos,
                    configuracion.DuracionMaximaSegundos,
                    configuracion.DuracionMinimaSegundos.HasValue,
                    configuracion.DuracionMaximaSegundos.HasValue,
                    "segundos");
            }
        }

        #endregion

        #region Video

        /// <summary>
        /// Valida los parámetros técnicos del video.
        /// </summary>
        private static void ValidarVideo(MultimediaValidationResult resultado, MultimediaTechnicalConfiguration configuracion)
        {
            var metadata = resultado.Metadata;

            ValidarResolucion(resultado, configuracion);

            ValidarLista(
                resultado, "Video", "Códec de video",
                metadata.CodecVideo,
                configuracion.CodecsVideoPermitidos,
                true);

            ValidarLista(
                resultado, "Video", "Perfil de video",
                metadata.PerfilVideo,
                configuracion.PerfilesVideoPermitidos);

            ValidarRango(
                resultado, "Video", "Nivel de video",
                metadata.NivelVideo,
                configuracion.NivelVideoMinimo,
                configuracion.NivelVideoMaximo,
                configuracion.ValidarNivelVideoMinimo,
                configuracion.ValidarNivelVideoMaximo);

            ValidarPositivo(
                resultado, "Video", "FPS",
                metadata.Fps, "FPS");

            ValidarRango(
                resultado, "Video", "FPS",
                metadata.Fps,
                configuracion.FpsMinimo,
                configuracion.FpsMaximo,
                configuracion.ValidarFpsMinimo,
                configuracion.ValidarFpsMaximo,
                "FPS");

            ValidarRango(
                resultado, "Video", "Bitrate promedio",
                metadata.BitrateVideoKbps,
                configuracion.BitrateVideoMinimoKbps,
                configuracion.BitrateVideoMaximoKbps,
                configuracion.ValidarBitrateVideoMinimo,
                configuracion.ValidarBitrateVideoMaximo,
                "kbps");

            ValidarPositivo(
                resultado, "Video", "Bitrate pico",
                metadata.BitratePicoVideoKbps, "kbps");

            ValidarRango(
                resultado, "Video",
                $"Bitrate pico (ventana de " +
                $"{configuracion.VentanaBitrateVideoSegundos} s)",
                metadata.BitratePicoVideoKbps,
                configuracion.BitratePicoVideoMinimoKbps,
                configuracion.BitratePicoVideoMaximoKbps,
                configuracion.ValidarBitratePicoVideoMinimo,
                configuracion.ValidarBitratePicoVideoMaximo,
                "kbps");

            ValidarLista(
                resultado, "Color", "Profundidad de color",
                FormatearValor(metadata.ProfundidadColor),
                configuracion.ProfundidadesColorPermitidas,
                true);

            ValidarLista(
                resultado, "Color", "Formato de píxel",
                metadata.FormatoPixel,
                configuracion.FormatosPixelPermitidos,
                true);

            if (configuracion.FaststartObligatorio == true &&
                metadata.Faststart != true)
            {
                AgregarError(
                    resultado,
                    "Video",
                    "Faststart",
                    metadata.Faststart.HasValue
                        ? "Deshabilitado"
                        : "No determinado",
                    "Habilitado",
                    "El archivo MP4 debe contar con Faststart.");
            }
        }

        #endregion

        #region Imagen

        /// <summary>
        /// Valida dimensiones y códec de una imagen.
        /// </summary>
        private static void ValidarImagen(MultimediaValidationResult resultado, MultimediaTechnicalConfiguration configuracion)
        {
            ValidarResolucion(resultado, configuracion);

            ValidarLista(
                resultado, "Imagen", "Códec de imagen",
                resultado.Metadata.CodecImagen,
                configuracion.CodecsImagenPermitidos,
                true);
        }

        #endregion

        #region Resolución

        /// <summary>
        /// Valida las dimensiones de videos e imágenes.
        /// </summary>
        private static void ValidarResolucion(MultimediaValidationResult resultado, MultimediaTechnicalConfiguration configuracion)
        {
            var metadata = resultado.Metadata;

            ValidarPositivo(
                resultado, "Resolución", "Ancho",
                metadata.Ancho, "px");

            ValidarPositivo(
                resultado, "Resolución", "Alto",
                metadata.Alto, "px");

            ValidarRango(
                resultado, "Resolución", "Ancho",
                metadata.Ancho,
                configuracion.AnchoMinimo,
                configuracion.AnchoMaximo,
                configuracion.ValidarAnchoMinimo,
                configuracion.ValidarAnchoMaximo,
                "px");

            ValidarRango(
                resultado, "Resolución", "Alto",
                metadata.Alto,
                configuracion.AltoMinimo,
                configuracion.AltoMaximo,
                configuracion.ValidarAltoMinimo,
                configuracion.ValidarAltoMaximo,
                "px");
        }

        #endregion

        #region Audio

        /// <summary>
        /// Valida los parámetros técnicos del audio.
        /// No realiza análisis de sonoridad ni recodificación.
        /// </summary>
        private static void ValidarAudio(MultimediaValidationResult resultado, MultimediaTechnicalConfiguration configuracion)
        {
            var metadata = resultado.Metadata;

            if (!metadata.TieneAudio)
            {
                if (configuracion.AudioObligatorio == true || metadata.TipoArchivo == "AUDIO")
                {
                    AgregarError(
                        resultado, "Audio", "Pista de audio",
                        "No contiene audio",
                        "Audio obligatorio",
                        "El archivo no contiene una pista de audio requerida.");
                }

                return;
            }

            ValidarLista(
                resultado, "Audio", "Códec de audio",
                metadata.CodecAudio,
                configuracion.CodecsAudioPermitidos,
                true);

            ValidarLista(
                resultado, "Audio", "Perfil de audio",
                metadata.PerfilAudio,
                configuracion.PerfilesAudioPermitidos);

            ValidarPositivo(
                resultado, "Audio", "Bitrate de audio",
                metadata.BitrateAudioKbps, "kbps");

            decimal? bitrateValidacion = metadata.BitrateAudioKbps;

            // Aplicar el redondeo configurado sin modificar la metadata.
            if (bitrateValidacion.HasValue)
            {
                bitrateValidacion = Math.Round(bitrateValidacion.Value, configuracion.DecimalesRedondeoBitrateAudio ?? 3, MidpointRounding.AwayFromZero);
            }

            ValidarRango(
                resultado, "Audio", "Bitrate de audio",
                bitrateValidacion,
                configuracion.BitrateAudioMinimoKbps,
                configuracion.BitrateAudioMaximoKbps,
                configuracion.ValidarBitrateAudioMinimo,
                configuracion.ValidarBitrateAudioMaximo,
                "kbps",
                FormatearValor(metadata.BitrateAudioKbps, "kbps"));

            ValidarLista(
                resultado, "Audio", "Frecuencia de muestreo (Hz)",
                FormatearValor(metadata.FrecuenciaAudioHz),
                configuracion.FrecuenciasAudioPermitidas,
                true);

            ValidarLista(
                resultado, "Audio", "Canales de audio",
                FormatearValor(metadata.CanalesAudio),
                configuracion.CanalesAudioPermitidos,
                true);

            // Validar las características específicas de MPEG.
            ValidarLista(
                resultado, "Audio", "Versión MPEG",
                metadata.VersionMpegAudio,
                configuracion.VersionesMpegAudioPermitidas);

            ValidarLista(
                resultado, "Audio", "Capa MPEG",
                metadata.CapaMpegAudio,
                configuracion.CapasMpegAudioPermitidas);

            ValidarLista(
                resultado, "Audio", "Modo de bitrate",
                metadata.ModoBitrateAudio,
                configuracion.ModosBitrateAudioPermitidos);
        }

        #endregion

        #region Sonoridad

        /// <summary>
        /// Valida la sonoridad integrada y el pico verdadero.
        /// No modifica ni normaliza el archivo.
        /// </summary>
        private static void ValidarSonoridad(MultimediaValidationResult resultado, MultimediaTechnicalConfiguration configuracion)
        {
            var analisis = resultado.AnalisisAudio;

            ValidarRango(
                resultado, "Sonoridad", "Sonoridad integrada",
                analisis.SonoridadLufs,
                configuracion.SonoridadMinimaLufs,
                configuracion.SonoridadMaximaLufs,
                configuracion.ValidarSonoridadMinima,
                configuracion.ValidarSonoridadMaxima,
                "LUFS");

            ValidarRango(
                resultado, "Sonoridad", "Pico verdadero",
                analisis.PicoVerdaderoDbtp,
                configuracion.PicoVerdaderoMinimoDbtp,
                configuracion.PicoVerdaderoMaximoDbtp,
                configuracion.ValidarPicoVerdaderoMinimo,
                configuracion.ValidarPicoVerdaderoMaximo,
                "dBTP");
        }

        #endregion

        #region Streams

        /// <summary>
        /// Valida la cantidad de pistas multimedia.
        /// </summary>
        private static void ValidarStreams(MultimediaValidationResult resultado, MultimediaTechnicalConfiguration configuracion)
        {
            var metadata = resultado.Metadata;

            ValidarRango(
                resultado, "Estructura", "Streams de video",
                metadata.TotalStreamsVideo,
                null, configuracion.StreamsVideoMaximos,
                false, configuracion.StreamsVideoMaximos.HasValue);

            ValidarRango(
                resultado, "Estructura", "Streams de audio",
                metadata.TotalStreamsAudio,
                null, configuracion.StreamsAudioMaximos,
                false, configuracion.StreamsAudioMaximos.HasValue);

            int streamsAdicionales =
                metadata.TotalStreams -
                metadata.TotalStreamsVideo -
                metadata.TotalStreamsAudio;

            if (configuracion.PermitirStreamsAdicionales == false &&
                streamsAdicionales > 0)
            {
                AgregarError(
                    resultado, "Estructura", "Streams adicionales",
                    streamsAdicionales.ToString(),
                    "0",
                    "El archivo contiene streams adicionales no permitidos.");
            }

            // El análisis de audio existente evalúa la primera pista.
            // No aceptar otras pistas sin haberlas validado.
            if (metadata.TotalStreamsAudio > 1 &&
                (configuracion.ValidarSonoridadMinima ||
                 configuracion.ValidarSonoridadMaxima ||
                 configuracion.ValidarPicoVerdaderoMinimo ||
                 configuracion.ValidarPicoVerdaderoMaximo))
            {
                resultado.ValidacionesOmitidas.Add(
                    "No es posible certificar la sonoridad de todas " +
                    "las pistas de audio con el analizador actual.");
            }

            if (metadata.TotalStreamsVideo > 1)
            {
                resultado.ValidacionesOmitidas.Add(
                    "No es posible certificar todos los streams de " +
                    "video con el analizador actual.");
            }
        }

        #endregion

        #region Métodos auxiliares

        /// <summary>
        /// Obtiene el identificador del catálogo de tipos multimedia.
        /// </summary>
        private static int ObtenerIdTipoArchivo(string tipoArchivo)
        {
            switch (tipoArchivo)
            {
                case "VIDEO":
                    return 1;

                case "IMAGEN":
                    return 2;

                case "AUDIO":
                    return 3;

                default:
                    throw new InvalidDataException(
                        $"Tipo multimedia no soportado: {tipoArchivo}.");
            }
        }

        /// <summary>
        /// Comprueba que un valor numérico exista y sea positivo.
        /// </summary>
        private static void ValidarPositivo(MultimediaValidationResult resultado, string categoria, string parametro, decimal? valor, string unidad = "")
        {
            if (!valor.HasValue || valor.Value <= 0)
            {
                AgregarError(
                    resultado, categoria, parametro,
                    FormatearValor(valor, unidad),
                    "Mayor que cero",
                    $"No se detectó un valor válido para {parametro}.");
            }
        }

        /// <summary>
        /// Valida un valor contra una lista de valores permitidos.
        /// </summary>
        private static void ValidarLista(MultimediaValidationResult resultado, string categoria, string parametro, string valor, string permitidos, bool obligatorio = false)
        {
            if (string.IsNullOrWhiteSpace(permitidos))
            {
                if (obligatorio)
                {
                    throw new InvalidDataException(
                        $"La configuración no define valores permitidos " +
                        $"para {parametro}.");
                }

                return;
            }

            foreach (string permitido in permitidos.Split(','))
            {
                if (!string.IsNullOrWhiteSpace(permitido) && !string.IsNullOrWhiteSpace(valor) && string.Equals(permitido.Trim(), valor.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    return;
                }
            }

            AgregarError(
                resultado, categoria, parametro,
                string.IsNullOrWhiteSpace(valor)
                    ? "No determinado"
                    : valor,
                permitidos,
                $"El parámetro {parametro} no corresponde " +
                "a los valores permitidos por el estándar.");
        }

        /// <summary>
        /// Valida los límites numéricos habilitados en SQL Server.
        /// </summary>
        private static void ValidarRango(MultimediaValidationResult resultado, string categoria, string parametro, decimal? valor, decimal? minimo, decimal? maximo, bool validarMinimo, bool validarMaximo, string unidad = "", string valorDetectado = null)
        {
            if (!validarMinimo && !validarMaximo)
            {
                return;
            }

            if ((validarMinimo && !minimo.HasValue) || (validarMaximo && !maximo.HasValue))
            {
                throw new InvalidDataException(
                    $"La validación de {parametro} está habilitada, " +
                    "pero no tiene sus límites configurados.");
            }

            if (validarMinimo && validarMaximo && minimo > maximo)
            {
                throw new InvalidDataException(
                    $"El rango configurado para {parametro} es inválido.");
            }

            string permitido;

            if (validarMinimo && validarMaximo)
            {
                permitido =
                    $"{FormatearValor(minimo, unidad)} a " +
                    $"{FormatearValor(maximo, unidad)}";
            }
            else if (validarMinimo)
            {
                permitido = $"Mínimo {FormatearValor(minimo, unidad)}";
            }
            else
            {
                permitido = $"Máximo {FormatearValor(maximo, unidad)}";
            }

            string motivo;

            if (!valor.HasValue)
            {
                motivo = $"No fue posible determinar {parametro}.";
            }
            else if (validarMinimo && valor.Value < minimo.Value)
            {
                motivo = $"{parametro} es inferior al mínimo permitido.";
            }
            else if (validarMaximo && valor.Value > maximo.Value)
            {
                motivo = $"{parametro} supera el máximo permitido.";
            }
            else
            {
                return;
            }

            AgregarError(
                resultado, categoria, parametro,
                valorDetectado ?? FormatearValor(valor, unidad),
                permitido, motivo);
        }

        /// <summary>
        /// Incorpora un incumplimiento al resultado de validación.
        /// </summary>
        private static void AgregarError(MultimediaValidationResult resultado, string categoria, string parametro, string valorDetectado, string valorPermitido, string motivo)
        {
            resultado.Errores.Add(new MultimediaValidationError
            {
                Categoria = categoria,
                Parametro = parametro,
                ValorDetectado = valorDetectado,
                ValorPermitido = valorPermitido,
                Motivo = motivo
            });
        }

        /// <summary>
        /// Formatea valores técnicos utilizando cultura invariable.
        /// </summary>
        private static string FormatearValor(decimal? valor, string unidad = "")
        {
            if (!valor.HasValue)
            {
                return "No determinado";
            }

            string texto = valor.Value.ToString("0.######", CultureInfo.InvariantCulture);

            return string.IsNullOrWhiteSpace(unidad) ? texto : $"{texto} {unidad}";
        }

        #endregion
    }
}