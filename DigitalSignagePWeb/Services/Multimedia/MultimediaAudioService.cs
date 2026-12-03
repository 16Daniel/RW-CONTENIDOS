using DigitalSignagePWeb.Models;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using System;
using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Gestiona el análisis y procesamiento técnico del audio
    /// de archivos multimedia mediante FFmpeg.
    /// </summary>
    public sealed class MultimediaAudioService
    {
        private readonly MultimediaProcessService _processService;

        /// <summary>
        /// Inicializa el servicio de procesamiento de audio.
        /// </summary>
        /// <param name="processService">
        /// Servicio de ejecución controlada de procesos multimedia.
        /// </param>
        public MultimediaAudioService(MultimediaProcessService processService)
        {
            _processService = processService ?? throw new ArgumentNullException(nameof(processService));
        }

        /// <summary>
        /// Analiza la sonoridad integrada, el pico verdadero
        /// y el rango de sonoridad mediante EBU R128.
        /// No normaliza ni modifica el archivo original.
        /// </summary>
        /// <param name="rutaArchivo">
        /// Ruta absoluta del archivo multimedia.
        /// </param>
        /// <param name="configuracion">
        /// Configuración técnica vigente recuperada desde SQL Server.
        /// </param>
        /// <param name="cancellationToken">
        /// Token de cancelación de la operación.
        /// </param>
        /// <returns>
        /// Resultado de las mediciones de audio realizadas por FFmpeg.
        /// </returns>
        /// <exception cref="InvalidDataException">
        /// No fue posible obtener mediciones de audio válidas.
        /// </exception>
        public async Task<MultimediaAudioAnalysisResult> AnalizarAudioAsync(string rutaArchivo, MultimediaTechnicalConfiguration configuracion, CancellationToken cancellationToken = default(CancellationToken))
        {
            rutaArchivo = ValidarRutaArchivo(rutaArchivo);

            if (configuracion == null)
            {
                throw new ArgumentNullException(nameof(configuracion));
            }

            // Analizar únicamente la primera pista de audio.
            // EBU R128 mide la sonoridad sin aplicar normalización.
            // Los mensajes individuales se omiten para conservar
            // únicamente el resumen final del análisis.
            string argumentos =
                "-hide_banner -nostats -v info " +
                "-protocol_whitelist file " +
                "-i \"" + rutaArchivo + "\" " +
                "-map 0:a:0 " +
                "-vn -sn -dn " +
                "-af \"ebur128=peak=true:framelog=verbose\" " +
                "-f null -";

            MultimediaProcessResult resultado = await _processService.EjecutarFFmpegAsync(argumentos, false, cancellationToken).ConfigureAwait(false);

            if (!resultado.Success)
            {
                throw new InvalidDataException(
                    $"No fue posible analizar el audio del archivo " +
                    $"'{Path.GetFileName(rutaArchivo)}'. " +
                    $"Código de salida: {resultado.ExitCode}. " +
                    $"Detalle: {resultado.StandardError}");
            }

            // Extraer las mediciones del resumen final de EBU R128.
            MultimediaAudioAnalysisResult analisis = ExtraerResultadoEbur128(resultado.StandardError);

            if (RequiereVerificacionPrecisa(analisis, configuracion))
            {
                return await AnalizarLoudnormAsync(rutaArchivo, cancellationToken).ConfigureAwait(false);
            }

            return analisis;
        }

        /// <summary>
        /// Determina si una medición rápida está próxima a un límite activo.
        /// </summary>
        /// <param name="analisis">Mediciones EBU R128.</param>
        /// <param name="configuracion">Límites técnicos vigentes.</param>
        /// <returns>True si se requiere una segunda medición.</returns>
        private static bool RequiereVerificacionPrecisa(MultimediaAudioAnalysisResult analisis, MultimediaTechnicalConfiguration configuracion)
        {
            return EstaCercaDelLimite(analisis.SonoridadLufs, configuracion.SonoridadMinimaLufs, configuracion.ValidarSonoridadMinima) ||
                   EstaCercaDelLimite(analisis.SonoridadLufs, configuracion.SonoridadMaximaLufs, configuracion.ValidarSonoridadMaxima) ||
                   EstaCercaDelLimite(analisis.PicoVerdaderoDbtp, configuracion.PicoVerdaderoMinimoDbtp, configuracion.ValidarPicoVerdaderoMinimo) ||
                   EstaCercaDelLimite(analisis.PicoVerdaderoDbtp, configuracion.PicoVerdaderoMaximoDbtp, configuracion.ValidarPicoVerdaderoMaximo);
        }

        /// <summary>
        /// Determina si la precisión del resumen EBU R128
        /// puede afectar la comparación contra un límite técnico activo.
        /// </summary>
        /// <param name="valor">Medición obtenida mediante EBU R128.</param>
        /// <param name="limite">Límite técnico configurado en SQL Server.</param>
        /// <param name="validar">Indica si la validación está habilitada.</param>
        /// <returns>
        /// True cuando se requiere una medición de mayor precisión.
        /// </returns>
        private static bool EstaCercaDelLimite(decimal valor, decimal? limite, bool validar)
        {
            if (!validar || !limite.HasValue)
            {
                return false;
            }

            // Margen de redondeo del resumen EBU R128,
            // cuya resolución es de un decimal.
            const decimal margenRedondeo = 0.05m;

            return Math.Abs(valor - limite.Value) <= margenRedondeo;
        }

        /// <summary>
        /// Obtiene las mediciones de entrada de loudnorm con dos decimales.
        /// No guarda ni modifica el audio. Los objetivos predeterminados
        /// del filtro no se utilizan como límites de aceptación.
        /// </summary>
        /// <param name="rutaArchivo">Ruta absoluta previamente validada.</param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <returns>Mediciones de entrada del filtro.</returns>
        private async Task<MultimediaAudioAnalysisResult> AnalizarLoudnormAsync(string rutaArchivo, CancellationToken cancellationToken)
        {
            string argumentos =
                "-hide_banner -nostats -v info " +
                "-protocol_whitelist file " +
                "-i \"" + rutaArchivo + "\" " +
                "-map 0:a:0 -vn -sn -dn " +
                "-af \"loudnorm=print_format=json\" -f null -";

            MultimediaProcessResult resultado = await _processService.EjecutarFFmpegAsync(argumentos, false, cancellationToken).ConfigureAwait(false);

            if (!resultado.Success)
            {
                throw new InvalidDataException(
                    $"No fue posible verificar las mediciones de audio de '{Path.GetFileName(rutaArchivo)}'. " +
                    $"Código de salida: {resultado.ExitCode}. Detalle: {resultado.StandardError}");
            }

            JObject informacion = ExtraerResultadoLoudnorm(resultado.StandardError);

            return new MultimediaAudioAnalysisResult
            {
                SonoridadLufs = ObtenerValorDecimal(informacion, "input_i"),
                PicoVerdaderoDbtp = ObtenerValorDecimal(informacion, "input_tp"),
                RangoSonoridadLu = ObtenerValorDecimal(informacion, "input_lra"),
                UmbralSonoridadLufs = ObtenerValorDecimal(informacion, "input_thresh"),
                CompensacionDb = null
            };
        }

        /// <summary>
        /// Extrae las mediciones del resumen final generado
        /// por el filtro EBU R128 de FFmpeg.
        /// </summary>
        /// <param name="salida">
        /// Salida estándar de errores generada por FFmpeg.
        /// </param>
        /// <returns>Mediciones técnicas del audio.</returns>
        /// <exception cref="InvalidDataException">
        /// El resumen no contiene mediciones válidas.
        /// </exception>
        private static MultimediaAudioAnalysisResult ExtraerResultadoEbur128(string salida)
        {
            if (string.IsNullOrWhiteSpace(salida))
            {
                throw new InvalidDataException(
                    "FFmpeg no devolvió información del análisis EBU R128.");
            }

            int posicionResumen = salida.LastIndexOf("Summary:", StringComparison.OrdinalIgnoreCase);

            if (posicionResumen < 0)
            {
                throw new InvalidDataException(
                    $"No se encontró el resumen EBU R128. Detalle: {salida}");
            }

            string resumen = salida.Substring(posicionResumen);

            return new MultimediaAudioAnalysisResult
            {
                SonoridadLufs = ObtenerValorEbur128(resumen, @"Integrated loudness:\s*I:\s*(\S+)\s+LUFS", "Sonoridad integrada"),

                PicoVerdaderoDbtp = ObtenerValorEbur128(resumen, @"True peak:\s*Peak:\s*(\S+)\s+dBFS", "Pico verdadero"),

                RangoSonoridadLu = ObtenerValorEbur128(resumen, @"Loudness range:\s*LRA:\s*(\S+)\s+LU", "Rango de sonoridad"),

                UmbralSonoridadLufs = ObtenerValorEbur128(resumen, @"Integrated loudness:.*?Threshold:\s*(\S+)\s+LUFS", "Umbral de sonoridad")
            };
        }

        /// <summary>
        /// Obtiene una medición decimal del resumen EBU R128.
        /// </summary>
        /// <param name="resumen">Resumen generado por FFmpeg.</param>
        /// <param name="patron">Expresión de búsqueda de la medición.</param>
        /// <param name="parametro">Nombre descriptivo de la medición.</param>
        /// <returns>Valor decimal detectado.</returns>
        /// <exception cref="InvalidDataException">
        /// La medición no existe o no contiene un valor decimal válido.
        /// </exception>
        private static decimal ObtenerValorEbur128(string resumen, string patron, string parametro)
        {
            Match coincidencia = Regex.Match(resumen, patron, RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.CultureInvariant);

            if (!coincidencia.Success)
            {
                throw new InvalidDataException(
                    $"No se encontró la medición '{parametro}' " +
                    $"en el resumen EBU R128. Detalle: {resumen}");
            }

            string valor = coincidencia.Groups[1].Value;

            if (!decimal.TryParse(valor, NumberStyles.Float, CultureInfo.InvariantCulture, out decimal resultado))
            {
                throw new InvalidDataException(
                    $"La medición '{parametro}' contiene un valor " +
                    $"no válido: '{valor}'.");
            }

            return resultado;
        }

        /// <summary>
        /// Valida la ruta absoluta y existencia del archivo multimedia.
        /// </summary>
        /// <param name="rutaArchivo">
        /// Ruta del archivo que será analizado.
        /// </param>
        /// <returns>Ruta absoluta normalizada.</returns>
        private static string ValidarRutaArchivo(string rutaArchivo)
        {
            if (string.IsNullOrWhiteSpace(rutaArchivo))
            {
                throw new ArgumentException(
                    "La ruta del archivo multimedia es obligatoria.",
                    nameof(rutaArchivo));
            }

            if (!Path.IsPathRooted(rutaArchivo))
            {
                throw new ArgumentException(
                    "La ruta del archivo debe ser absoluta.",
                    nameof(rutaArchivo));
            }

            rutaArchivo = Path.GetFullPath(rutaArchivo);

            if (!File.Exists(rutaArchivo))
            {
                throw new FileNotFoundException(
                    "No se encontró el archivo multimedia.",
                    rutaArchivo);
            }

            return rutaArchivo;
        }

        /// <summary>
        /// Comprueba que la configuración técnica contenga
        /// los parámetros requeridos para el análisis de audio.
        /// </summary>
        /// <param name="configuracion">
        /// Configuración técnica multimedia vigente.
        /// </param>
        private static void ValidarConfiguracionAudio(MultimediaTechnicalConfiguration configuracion)
        {
            if (configuracion == null)
            {
                throw new ArgumentNullException(
                    nameof(configuracion));
            }

            if (!configuracion.SonoridadObjetivoLufs.HasValue)
            {
                throw new InvalidDataException(
                    $"La configuración técnica versión " +
                    $"{configuracion.VersionEstandar} no contiene " +
                    "una sonoridad objetivo.");
            }

            if (!configuracion.PicoVerdaderoMaximoDbtp.HasValue)
            {
                throw new InvalidDataException(
                    $"La configuración técnica versión " +
                    $"{configuracion.VersionEstandar} no contiene " +
                    "un pico verdadero máximo.");
            }

            // Validar los rangos admitidos por el filtro loudnorm.
            // Estos límites pertenecen a FFmpeg, no al estándar
            // técnico de aceptación de Rebel Wings.
            decimal sonoridad = configuracion.SonoridadObjetivoLufs.Value;

            decimal pico = configuracion.PicoVerdaderoMaximoDbtp.Value;

            if (sonoridad < -70m || sonoridad > -5m)
            {
                throw new InvalidDataException(
                    $"La sonoridad objetivo configurada ({sonoridad} LUFS) " +
                    "está fuera del rango admitido por FFmpeg (-70 a -5 LUFS).");
            }

            if (pico < -9m || pico > 0m)
            {
                throw new InvalidDataException(
                    $"El pico verdadero configurado ({pico} dBTP) " +
                    "está fuera del rango admitido por FFmpeg (-9 a 0 dBTP).");
            }
        }

        /// <summary>
        /// Extrae el bloque JSON generado por el filtro loudnorm
        /// desde la salida de diagnóstico de FFmpeg.
        /// </summary>
        /// <param name="salida">
        /// Salida de diagnóstico del proceso FFmpeg.
        /// </param>
        /// <returns>Información JSON del análisis de audio.</returns>
        private static JObject ExtraerResultadoLoudnorm(string salida)
        {
            if (string.IsNullOrWhiteSpace(salida))
            {
                throw new InvalidDataException(
                    "FFmpeg no devolvió información del análisis de audio.");
            }

            int posicionCampo = salida.LastIndexOf(
                "\"input_i\"",
                StringComparison.Ordinal);

            if (posicionCampo < 0)
            {
                throw new InvalidDataException(
                    "No se encontró el resultado de loudnorm. " +
                    "Detalle: " + salida);
            }

            int inicio = salida.LastIndexOf('{', posicionCampo);
            int fin = salida.IndexOf('}', posicionCampo);

            if (inicio < 0 || fin <= inicio)
            {
                throw new InvalidDataException(
                    "El resultado JSON del análisis de audio está incompleto. " +
                    "Detalle: " + salida);
            }

            string json = salida.Substring(inicio, fin - inicio + 1);

            try
            {
                return JObject.Parse(json);
            }
            catch (JsonException ex)
            {
                throw new InvalidDataException(
                    "No fue posible interpretar el resultado de loudnorm. " +
                    "Detalle: " + ex.Message,
                    ex);
            }
        }

        /// <summary>
        /// Obtiene una medición decimal del resultado de loudnorm,
        /// utilizando una cultura independiente del servidor.
        /// </summary>
        /// <param name="informacion">
        /// Resultado JSON del análisis.
        /// </param>
        /// <param name="campo">
        /// Nombre de la propiedad que contiene la medición.
        /// </param>
        /// <returns>Valor decimal de la medición.</returns>
        private static decimal ObtenerValorDecimal(JObject informacion, string campo)
        {
            string valor = informacion[campo]?.ToString();

            if (!decimal.TryParse(valor, NumberStyles.Float, CultureInfo.InvariantCulture, out decimal resultado))
            {
                throw new InvalidDataException(
                    $"No fue posible obtener una medición válida " +
                    $"de audio para '{campo}'. " +
                    $"Valor detectado: '{valor ?? "NULL"}'. " +
                    "El audio podría contener silencio o una señal " +
                    "insuficiente para realizar la medición.");
            }

            return resultado;
        }

        /// <summary>
        /// Determina si las mediciones de audio incumplen
        /// los límites técnicos vigentes de sonoridad y pico verdadero.
        /// </summary>
        /// <param name="analisis">Mediciones del audio original.</param>
        /// <param name="configuracion">Configuración técnica vigente.</param>
        /// <returns>
        /// True cuando el audio requiere una corrección de sonoridad
        /// o pico verdadero.
        /// </returns>
        public bool RequiereNormalizacion(MultimediaAudioAnalysisResult analisis, MultimediaTechnicalConfiguration configuracion)
        {
            if (analisis == null)
                throw new ArgumentNullException(nameof(analisis));

            if (configuracion == null)
                throw new ArgumentNullException(nameof(configuracion));

            bool requiereNormalizacion = false;

            // Validar sonoridad mínima.
            if (configuracion.ValidarSonoridadMinima)
            {
                if (!configuracion.SonoridadMinimaLufs.HasValue)
                {
                    throw new InvalidDataException(
                        "La validación de sonoridad mínima está habilitada, " +
                        "pero no tiene un límite configurado.");
                }

                if (analisis.SonoridadLufs < configuracion.SonoridadMinimaLufs.Value)
                {
                    requiereNormalizacion = true;
                }
            }

            // Validar sonoridad máxima.
            if (configuracion.ValidarSonoridadMaxima)
            {
                if (!configuracion.SonoridadMaximaLufs.HasValue)
                {
                    throw new InvalidDataException(
                        "La validación de sonoridad máxima está habilitada, " +
                        "pero no tiene un límite configurado.");
                }

                if (analisis.SonoridadLufs > configuracion.SonoridadMaximaLufs.Value)
                {
                    requiereNormalizacion = true;
                }
            }

            // Validar pico verdadero mínimo.
            if (configuracion.ValidarPicoVerdaderoMinimo)
            {
                if (!configuracion.PicoVerdaderoMinimoDbtp.HasValue)
                {
                    throw new InvalidDataException(
                        "La validación de pico verdadero mínimo está habilitada, " +
                        "pero no tiene un límite configurado.");
                }

                if (analisis.PicoVerdaderoDbtp < configuracion.PicoVerdaderoMinimoDbtp.Value)
                {
                    requiereNormalizacion = true;
                }
            }

            // Validar pico verdadero máximo.
            if (configuracion.ValidarPicoVerdaderoMaximo)
            {
                if (!configuracion.PicoVerdaderoMaximoDbtp.HasValue)
                {
                    throw new InvalidDataException(
                        "La validación de pico verdadero máximo está habilitada, " +
                        "pero no tiene un límite configurado.");
                }

                if (analisis.PicoVerdaderoDbtp > configuracion.PicoVerdaderoMaximoDbtp.Value)
                {
                    requiereNormalizacion = true;
                }
            }

            return requiereNormalizacion;
        }


        /// <summary>
        /// Normaliza el audio de un archivo multimedia mediante
        /// las mediciones obtenidas durante el análisis inicial.
        /// Conserva el archivo original y genera una salida independiente.
        /// </summary>
        /// <param name="rutaOrigen">Ruta del archivo original.</param>
        /// <param name="rutaDestino">Ruta del archivo normalizado.</param>
        /// <param name="metadata">Metadatos del archivo original.</param>
        /// <param name="analisis">Mediciones iniciales de audio.</param>
        /// <param name="configuracion">Configuración técnica vigente.</param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <returns>Tarea de procesamiento del archivo multimedia.</returns>
        public async Task NormalizarAudioAsync(string rutaOrigen, string rutaDestino, MultimediaMetadata metadata, MultimediaAudioAnalysisResult analisis, MultimediaTechnicalConfiguration configuracion, CancellationToken cancellationToken = default(CancellationToken))
        {
            rutaOrigen = ValidarRutaArchivo(rutaOrigen);

            if (metadata == null)
                throw new ArgumentNullException(nameof(metadata));

            if (analisis == null)
                throw new ArgumentNullException(nameof(analisis));

            ValidarConfiguracionAudio(configuracion);

            if (!metadata.TieneAudio)
            {
                throw new InvalidDataException(
                    "El archivo multimedia no contiene audio.");
            }

            if (configuracion.NormalizacionAudioHabilitada != true)
            {
                throw new InvalidOperationException(
                    "La normalización de audio no está habilitada " +
                    "en la configuración técnica vigente.");
            }

            if (!RequiereNormalizacion(analisis, configuracion))
            {
                throw new InvalidOperationException(
                    "El audio ya cumple los límites de sonoridad " +
                    "y pico verdadero configurados.");
            }

            // Validar la ruta de salida.
            if (string.IsNullOrWhiteSpace(rutaDestino) || !Path.IsPathRooted(rutaDestino))
            {
                throw new ArgumentException(
                    "La ruta de destino debe ser absoluta.",
                    nameof(rutaDestino));
            }

            rutaDestino = Path.GetFullPath(rutaDestino);

            if (string.Equals(rutaOrigen, rutaDestino, StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException(
                    "La ruta de destino no puede ser igual a la de origen.");
            }

            if (File.Exists(rutaDestino))
            {
                throw new IOException(
                    $"El archivo de destino ya existe: {rutaDestino}");
            }

            if (!Directory.Exists(Path.GetDirectoryName(rutaDestino)))
            {
                throw new DirectoryNotFoundException(
                    $"No existe el directorio de destino: {rutaDestino}");
            }

            // Verificar los parámetros necesarios para conservar
            // las características técnicas del audio original.
            if (!metadata.BitrateAudioKbps.HasValue || metadata.BitrateAudioKbps.Value <= 0 || !metadata.FrecuenciaAudioHz.HasValue ||
                metadata.FrecuenciaAudioHz.Value <= 0 || !metadata.CanalesAudio.HasValue || metadata.CanalesAudio.Value <= 0)
            {
                throw new InvalidDataException(
                    "El archivo no contiene información válida de bitrate, " +
                    "frecuencia o canales de audio.");
            }

            // Esta implementación procesa un único stream de audio.
            if (metadata.TotalStreamsAudio != 1)
            {
                throw new InvalidDataException(
                    $"La normalización requiere un único stream de audio. " +
                    $"Streams detectados: {metadata.TotalStreamsAudio}.");
            }

            var cultura = CultureInfo.InvariantCulture;

            // La normalización requiere una primera pasada con sus propios objetivos.
            // No reutilizar mediciones EBU R128 ni objetivos predeterminados.
            string argumentosAnalisis =
                "-hide_banner -nostats -v info -protocol_whitelist file " +
                "-i \"" + rutaOrigen + "\" -map 0:a:0 -vn -sn -dn " +
                "-af \"loudnorm=I=" + configuracion.SonoridadObjetivoLufs.Value.ToString(cultura) +
                ":TP=" + configuracion.PicoVerdaderoMaximoDbtp.Value.ToString(cultura) +
                ":print_format=json\" -f null -";

            MultimediaProcessResult primeraPasada = await _processService.EjecutarFFmpegAsync(argumentosAnalisis, false, cancellationToken).ConfigureAwait(false);

            if (!primeraPasada.Success)
                throw new InvalidDataException($"Error en la primera pasada de normalización. Código: {primeraPasada.ExitCode}. Detalle: {primeraPasada.StandardError}");

            JObject mediciones = ExtraerResultadoLoudnorm(primeraPasada.StandardError);
            analisis = new MultimediaAudioAnalysisResult
            {
                SonoridadLufs = ObtenerValorDecimal(mediciones, "input_i"),
                PicoVerdaderoDbtp = ObtenerValorDecimal(mediciones, "input_tp"),
                RangoSonoridadLu = ObtenerValorDecimal(mediciones, "input_lra"),
                UmbralSonoridadLufs = ObtenerValorDecimal(mediciones, "input_thresh"),
                CompensacionDb = ObtenerValorDecimal(mediciones, "target_offset")
            };

            // Construir el filtro loudnorm utilizando las mediciones
            // obtenidas durante la primera pasada.
            string filtro =
                "loudnorm=" +
                "I=" + configuracion.SonoridadObjetivoLufs.Value.ToString(cultura) +
                ":TP=" + configuracion.PicoVerdaderoMaximoDbtp.Value.ToString(cultura) +
                ":measured_I=" + analisis.SonoridadLufs.ToString(cultura) +
                ":measured_TP=" + analisis.PicoVerdaderoDbtp.ToString(cultura) +
                ":measured_LRA=" + analisis.RangoSonoridadLu.ToString(cultura) +
                ":measured_thresh=" + analisis.UmbralSonoridadLufs.ToString(cultura) +
                ":offset=" + analisis.CompensacionDb.Value.ToString(cultura) +
                ":linear=true" +
                ":print_format=json";

            // Obtener el bitrate nominal a partir del audio original.
            decimal bitrateAudio = Math.Round(metadata.BitrateAudioKbps.Value, 0, MidpointRounding.AwayFromZero);

            string parametrosAudio =
                "-af \"" + filtro + "\" " +
                "-b:a " + bitrateAudio.ToString(cultura) + "k " +
                "-ar " + metadata.FrecuenciaAudioHz.Value.ToString(cultura) + " " +
                "-ac " + metadata.CanalesAudio.Value.ToString(cultura) + " ";

            string argumentos =
                "-hide_banner -nostats -v info -n -xerror " +
                "-protocol_whitelist file " +
                "-i \"" + rutaOrigen + "\" ";

            // Seleccionar el procesamiento según el formato multimedia.
            switch (metadata.TipoArchivo)
            {
                case "VIDEO":

                    if (metadata.FormatoDetectado != "mp4" || metadata.TotalStreamsVideo != 1 || !string.Equals(Path.GetExtension(rutaDestino), ".mp4", StringComparison.OrdinalIgnoreCase))
                    {
                        throw new InvalidDataException(
                            "La normalización de video requiere un MP4 " +
                            "con un único stream de video y destino MP4.");
                    }

                    // Conservar el video sin recodificar.
                    // Normalizar únicamente el audio y conservar Faststart.
                    argumentos +=
                        "-map 0:v:0 -map 0:a:0 " +
                        "-c:v copy " +
                        "-c:a aac -profile:a aac_low " +
                        parametrosAudio +
                        "-movflags +faststart -f mp4 ";

                    break;

                case "AUDIO":

                    if (metadata.FormatoDetectado != "mp3" || !string.Equals(Path.GetExtension(rutaDestino), ".mp3", StringComparison.OrdinalIgnoreCase))
                    {
                        throw new InvalidDataException(
                            "La normalización de audio requiere " +
                            "un archivo MP3 y destino MP3.");
                    }

                    argumentos +=
                        "-map 0:a:0 -vn " +
                        "-c:a libmp3lame " +
                        parametrosAudio +
                        "-f mp3 ";

                    break;

                default:

                    throw new InvalidDataException(
                        $"El tipo de archivo '{metadata.TipoArchivo}' " +
                        "no admite normalización de audio.");
            }

            argumentos += "\"" + rutaDestino + "\"";

            // Ejecutar FFmpeg utilizando el timeout de procesamiento
            // existente en Web.config.
            MultimediaProcessResult resultado =
                await _processService.EjecutarFFmpegAsync(argumentos, true, cancellationToken).ConfigureAwait(false);

            if (!resultado.Success)
            {
                throw new InvalidDataException(
                    $"No fue posible normalizar el archivo " +
                    $"'{Path.GetFileName(rutaOrigen)}'. " +
                    $"Código de salida: {resultado.ExitCode}. " +
                    $"Detalle: {resultado.StandardError}");
            }

            // Confirmar que FFmpeg generó un archivo de salida.
            if (!File.Exists(rutaDestino) || new FileInfo(rutaDestino).Length <= 0)
            {
                throw new IOException(
                    "FFmpeg no generó un archivo normalizado válido.");
            }
        }







    }
}