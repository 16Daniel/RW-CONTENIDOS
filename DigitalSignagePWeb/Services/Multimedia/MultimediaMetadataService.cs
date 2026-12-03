using System;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using DigitalSignagePWeb.Models;
using System.Collections.Generic;

namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Extrae las características técnicas de archivos multimedia
    /// mediante FFprobe, sin modificar su contenido original.
    /// </summary>
    public sealed class MultimediaMetadataService
    {
        private readonly MultimediaProcessService _processService;
        private readonly Dictionary<int, MultimediaTechnicalConfiguration>_configuracionesTecnicas;

        /// <summary>
        /// Inicializa el servicio de extracción de metadatos
        /// utilizando las configuraciones técnicas vigentes.
        /// </summary>
        /// <param name="processService">
        /// Servicio de ejecución controlada de procesos multimedia.
        /// </param>
        /// <param name="configuracionesTecnicas">
        /// Configuraciones técnicas recuperadas desde SQL Server.
        /// </param>
        public MultimediaMetadataService(MultimediaProcessService processService, IEnumerable<MultimediaTechnicalConfiguration> configuracionesTecnicas)
        {
            _processService = processService ?? throw new ArgumentNullException(nameof(processService));

            if (configuracionesTecnicas == null)
            {
                throw new ArgumentNullException(
                    nameof(configuracionesTecnicas));
            }

            _configuracionesTecnicas = configuracionesTecnicas.ToDictionary(x => x.IdTipoArchivo);

            // Verificar que existan las configuraciones
            // de los tres tipos multimedia soportados.
            foreach (int idTipoArchivo in new[] { 1, 2, 3 })
            {
                if (!_configuracionesTecnicas.ContainsKey(idTipoArchivo))
                {
                    throw new InvalidDataException(
                        $"No existe una configuración técnica vigente " +
                        $"para el tipo de archivo {idTipoArchivo}.");
                }
            }
        }

        /// <summary>
        /// Obtiene los metadatos técnicos de un archivo multimedia.
        /// </summary>
        /// <param name="rutaArchivo">
        /// Ruta absoluta interna del archivo multimedia.
        /// </param>
        /// <param name="cancellationToken">
        /// Token de cancelación de la operación.
        /// </param>
        /// <returns>
        /// Información técnica obtenida mediante FFprobe.
        /// </returns>
        /// <exception cref="FileNotFoundException">
        /// El archivo multimedia no existe.
        /// </exception>
        /// <exception cref="InvalidDataException">
        /// No fue posible obtener información multimedia válida.
        /// </exception>
        public async Task<MultimediaMetadata> ObtenerMetadataAsync(string rutaArchivo, CancellationToken cancellationToken = default(CancellationToken))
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

            // Solicitar únicamente las propiedades técnicas necesarias.
            // Restringir los protocolos de entrada a archivos locales.
            string argumentos =
                "-hide_banner -v error " +
                "-protocol_whitelist file " +
                "-show_entries " +
                "format=format_name,duration,bit_rate:" +
                "stream=codec_type,codec_name,profile,level," +
                "width,height,pix_fmt,bits_per_raw_sample," +
                "avg_frame_rate,r_frame_rate,bit_rate," +
                "sample_rate,channels:" +
                "stream_disposition=attached_pic " +
                "-of json " +
                "-i \"" + rutaArchivo + "\"";

            MultimediaProcessResult resultado = await _processService.EjecutarFFprobeAsync(argumentos,cancellationToken).ConfigureAwait(false);

            if (!resultado.Success)
            {
                throw new InvalidDataException(
                    $"No fue posible analizar el archivo multimedia. " +
                    $"Código de salida: {resultado.ExitCode}. " +
                    $"Detalle: {resultado.StandardError}");
            }

            if (string.IsNullOrWhiteSpace(resultado.StandardOutput))
            {
                throw new InvalidDataException(
                    "FFprobe no devolvió información multimedia.");
            }

            JObject informacion = JObject.Parse(resultado.StandardOutput);

            MultimediaMetadata metadata = ConstruirMetadata(
                informacion,
                rutaArchivo);

            // Analizar las características adicionales del contenedor MP4.
            if (metadata.TipoArchivo == "VIDEO" &&
                metadata.FormatoDetectado == "mp4")
            {
                MultimediaTechnicalConfiguration configuracionVideo =
                    _configuracionesTecnicas[1];

                // Verificar que la ventana de medición esté configurada.
                if (!configuracionVideo.VentanaBitrateVideoSegundos.HasValue ||
                    configuracionVideo.VentanaBitrateVideoSegundos.Value <= 0)
                {
                    throw new InvalidDataException(
                        $"La configuración técnica de video, versión " +
                        $"{configuracionVideo.VersionEstandar}, no contiene " +
                        "una ventana de bitrate válida.");
                }

                var mp4Service = new MultimediaMp4Service();

                // Calcular el bitrate pico utilizando la ventana
                // definida en SQL Server.
                metadata.BitratePicoVideoKbps =
                    await mp4Service.ObtenerBitratePicoAsync(
                        rutaArchivo,
                        _processService,
                        configuracionVideo.VentanaBitrateVideoSegundos.Value,
                        cancellationToken).ConfigureAwait(false);
            }

            // Obtener las características específicas de MP3.
            if (metadata.TipoArchivo == "AUDIO" &&
                metadata.FormatoDetectado == "mp3")
            {
                var mp3Service = new MultimediaMp3Service();

                mp3Service.ObtenerCaracteristicas(
                    rutaArchivo,
                    metadata,
                    cancellationToken);
            }

            return metadata;
        }

        /// <summary>
        /// Transforma la información JSON de FFprobe
        /// en el modelo interno de metadatos multimedia.
        /// </summary>
        /// <param name="informacion">Información JSON de FFprobe.</param>
        /// <param name="rutaArchivo">Ruta del archivo analizado.</param>
        /// <returns>Modelo de metadatos multimedia.</returns>
        private static MultimediaMetadata ConstruirMetadata(JObject informacion, string rutaArchivo)
        {
            JObject formato = informacion["format"] as JObject;

            JArray streams = informacion["streams"] as JArray;

            if (formato == null || streams == null || streams.Count == 0)
            {
                throw new InvalidDataException(
                    "El archivo no contiene información multimedia válida.");
            }

            // Excluir portadas incrustadas en archivos de audio.
            var streamsVideo = streams.Where(s =>
                    (string)s["codec_type"] == "video" &&
                    (int?)s["disposition"]?["attached_pic"] != 1)
                .ToList();

            var streamsAudio = streams
                .Where(s => (string)s["codec_type"] == "audio")
                .ToList();

            JToken video = streamsVideo.FirstOrDefault();

            JToken audio = streamsAudio.FirstOrDefault();

            MultimediaMetadata metadata = new MultimediaMetadata
            {
                Formato = (string)formato["format_name"],

                TamanioBytes = new FileInfo(rutaArchivo).Length,

                DuracionSegundos = ObtenerDecimal(formato["duration"]),

                BitrateTotalKbps = ObtenerBitrateKbps(formato["bit_rate"]),

                TotalStreams = streams.Count,

                TotalStreamsVideo = streamsVideo.Count,

                TotalStreamsAudio = streamsAudio.Count
            };

            if (video != null)
            {
                metadata.CodecVideo = (string)video["codec_name"];

                metadata.PerfilVideo = (string)video["profile"];

                metadata.Ancho = ObtenerEntero(video["width"]);

                metadata.Alto = ObtenerEntero(video["height"]);

                metadata.Fps = ObtenerFps(video["avg_frame_rate"]);

                metadata.FpsNominal = ObtenerFps(video["r_frame_rate"]);

                metadata.BitrateVideoKbps = ObtenerBitrateKbps(video["bit_rate"]);

                metadata.FormatoPixel = (string)video["pix_fmt"];

                metadata.ProfundidadColor = ObtenerEntero(video["bits_per_raw_sample"]);

                // FFprobe representa el nivel H.264 como entero.
                // Ejemplo: 40 corresponde al nivel 4.0.
                int? nivel = ObtenerEntero(video["level"]);

                if (metadata.CodecVideo == "h264" && nivel.HasValue && nivel.Value > 0)
                {
                    metadata.NivelVideo = nivel.Value / 10m;
                }

                // Inferir profundidad cuando el formato de píxel
                // identifica inequívocamente video YUV de 8 bits.
                if ((!metadata.ProfundidadColor.HasValue || metadata.ProfundidadColor.Value <= 0) && metadata.FormatoPixel == "yuv420p")
                {
                    metadata.ProfundidadColor = 8;
                }
            }

            if (audio != null)
            {
                metadata.CodecAudio = (string)audio["codec_name"];

                metadata.PerfilAudio = (string)audio["profile"];

                metadata.BitrateAudioKbps = ObtenerBitrateKbps(audio["bit_rate"]);

                metadata.FrecuenciaAudioHz =  ObtenerEntero(audio["sample_rate"]);

                metadata.CanalesAudio = ObtenerEntero(audio["channels"]);
            }

            IdentificarTipoMultimedia(metadata, rutaArchivo);

            // Verificar Faststart únicamente en archivos MP4.
            if (metadata.TipoArchivo == "VIDEO" &&
                metadata.FormatoDetectado == "mp4")
            {
                MultimediaMp4Service mp4Service = new MultimediaMp4Service();

                metadata.Faststart = mp4Service.ValidarFaststart(rutaArchivo);
            }

            return metadata;
        }

        /// <summary>
        /// Convierte un valor JSON en un número decimal,
        /// utilizando una cultura independiente del servidor.
        /// </summary>
        /// <param name="valor">Valor obtenido de FFprobe.</param>
        /// <returns>Valor decimal o null si no está disponible.</returns>
        private static decimal? ObtenerDecimal(JToken valor)
        {
            if (valor == null || valor.Type == JTokenType.Null)
            {
                return null;
            }

            if (decimal.TryParse(valor.ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out decimal resultado))
            {
                return resultado;
            }

            return null;
        }

        /// <summary>
        /// Convierte un valor JSON en un número entero.
        /// </summary>
        /// <param name="valor">Valor obtenido de FFprobe.</param>
        /// <returns>Valor entero o null si no está disponible.</returns>
        private static int? ObtenerEntero(JToken valor)
        {
            if (valor == null || valor.Type == JTokenType.Null)
            {
                return null;
            }

            if (int.TryParse(valor.ToString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out int resultado))
            {
                return resultado;
            }

            return null;
        }

        /// <summary>
        /// Convierte un bitrate expresado en bits por segundo
        /// a kilobits por segundo.
        /// </summary>
        /// <param name="valor">Bitrate original en bits por segundo.</param>
        /// <returns>Bitrate en kbps o null.</returns>
        private static decimal? ObtenerBitrateKbps(JToken valor)
        {
            decimal? bitrate = ObtenerDecimal(valor);

            return bitrate.HasValue && bitrate.Value > 0 ? bitrate.Value / 1000m : (decimal?)null;
        }

        /// <summary>
        /// Convierte una frecuencia de cuadros expresada
        /// como fracción en cuadros por segundo.
        /// </summary>
        /// <param name="valor">
        /// Frecuencia de cuadros, por ejemplo 30000/1001.
        /// </param>
        /// <returns>Cuadros por segundo o null.</returns>
        private static decimal? ObtenerFps(JToken valor)
        {
            if (valor == null)
            {
                return null;
            }

            string[] partes = valor.ToString().Split('/');

            if (partes.Length != 2)
            {
                return null;
            }

            if (!decimal.TryParse(partes[0], NumberStyles.Float,CultureInfo.InvariantCulture,out decimal numerador) ||
                !decimal.TryParse(partes[1], NumberStyles.Float, CultureInfo.InvariantCulture, out decimal denominador))
            {
                return null;
            }

            if (numerador <= 0 || denominador <= 0)
            {
                return null;
            }

            return Math.Round(numerador / denominador, 6, MidpointRounding.AwayFromZero);
        }

        /// <summary>
        /// Identifica el tipo multimedia mediante el formato
        /// y los códecs detectados por FFprobe.
        /// Elimina metadatos temporales que no aplican a imágenes.
        /// </summary>
        /// <param name="metadata">Metadatos obtenidos del archivo.</param>
        /// <param name="rutaArchivo">Ruta del archivo analizado.</param>
        /// <exception cref="InvalidDataException">
        /// El formato no está permitido o no corresponde a su extensión.
        /// </exception>
        private static void IdentificarTipoMultimedia(MultimediaMetadata metadata, string rutaArchivo)
        {
            string extension = Path.GetExtension(rutaArchivo).TrimStart('.').ToLowerInvariant();

            string[] formatos = (metadata.Formato ?? string.Empty).ToLowerInvariant().Split(',');

            // Identificar imágenes JPEG.
            if ((formatos.Contains("image2") ||
                 formatos.Contains("jpeg_pipe")) &&
                metadata.CodecVideo == "mjpeg" &&
                metadata.TotalStreamsVideo == 1 &&
                metadata.TotalStreamsAudio == 0)
            {
                metadata.TipoArchivo = "IMAGEN";
                metadata.FormatoDetectado = "jpeg";
            }
            // Identificar imágenes PNG.
            else if ((formatos.Contains("png_pipe") ||
                      formatos.Contains("image2")) &&
                     metadata.CodecVideo == "png" &&
                     metadata.TotalStreamsVideo == 1 &&
                     metadata.TotalStreamsAudio == 0)
            {
                metadata.TipoArchivo = "IMAGEN";
                metadata.FormatoDetectado = "png";
            }
            // Identificar contenedores de la familia MP4.
            else if (formatos.Contains("mp4") && metadata.TotalStreamsVideo > 0)
            {
                metadata.TipoArchivo = "VIDEO";
                metadata.FormatoDetectado = "mp4";
            }
            // Identificar archivos MP3.
            else if (formatos.Contains("mp3") && metadata.CodecAudio == "mp3" && metadata.TotalStreamsVideo == 0 && metadata.TotalStreamsAudio > 0)
            {
                metadata.TipoArchivo = "AUDIO";
                metadata.FormatoDetectado = "mp3";
            }
            else
            {
                throw new InvalidDataException(
                    $"Formato multimedia no autorizado. " +
                    $"Formato detectado: {metadata.Formato}.");
            }

            // Comprobar correspondencia entre extensión y formato.
            bool extensionValida = metadata.FormatoDetectado == extension || (metadata.FormatoDetectado == "jpeg" && extension == "jpg");

            if (!extensionValida)
            {
                throw new InvalidDataException(
                    $"La extensión '{extension}' no corresponde " +
                    $"al formato detectado '{metadata.FormatoDetectado}'.");
            }

            // Limpiar propiedades que no corresponden a imágenes.
            if (metadata.TipoArchivo == "IMAGEN")
            {
                metadata.CodecImagen = metadata.CodecVideo;
                metadata.CodecVideo = null;
                metadata.PerfilVideo = null;
                metadata.NivelVideo = null;
                metadata.Fps = null;
                metadata.FpsNominal = null;
                metadata.DuracionSegundos = null;
                metadata.BitrateTotalKbps = null;
                metadata.BitrateVideoKbps = null;
            }
        }

    }
}