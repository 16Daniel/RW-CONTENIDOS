

namespace DigitalSignagePWeb.Models
{
    /// <summary>
    /// Representa las características técnicas obtenidas
    /// de un archivo multimedia.
    /// </summary>
    public sealed class MultimediaMetadata
    {
        // Información general.
        public string Formato { get; set; }
        public string TipoArchivo { get; set; }
        public string FormatoDetectado { get; set; }
        public string CodecImagen { get; set; }
        public long TamanioBytes { get; set; }
        public decimal? DuracionSegundos { get; set; }
        public decimal? BitrateTotalKbps { get; set; }

        // Información de video e imagen.
        public string CodecVideo { get; set; }
        public string PerfilVideo { get; set; }
        public decimal? NivelVideo { get; set; }
        public int? Ancho { get; set; }
        public int? Alto { get; set; }
        public decimal? Fps { get; set; }
        public decimal? FpsNominal { get; set; }
        public decimal? BitrateVideoKbps { get; set; }

        /// <summary>
        /// Bitrate máximo de video medido mediante una ventana
        /// deslizante definida en la configuración técnica multimedia.
        /// </summary>
        public decimal? BitratePicoVideoKbps { get; set; }
        public bool? Faststart { get; set; }
        public int? ProfundidadColor { get; set; }
        public string FormatoPixel { get; set; }

        // Información de audio.
        public string CodecAudio { get; set; }
        public string PerfilAudio { get; set; }
        public decimal? BitrateAudioKbps { get; set; }
        public int? FrecuenciaAudioHz { get; set; }
        public int? CanalesAudio { get; set; }

        // Información de los flujos multimedia.
        public int TotalStreamsVideo { get; set; }
        public int TotalStreamsAudio { get; set; }
        public int TotalStreams { get; set; }

        /// <summary>
        /// Indica si el archivo contiene video real.
        /// </summary>
        public bool TieneVideo => TipoArchivo == "VIDEO" && TotalStreamsVideo > 0;

        /// <summary>
        /// Indica si el archivo corresponde a una imagen.
        /// </summary>
        public bool TieneImagen => TipoArchivo == "IMAGEN";

        /// <summary>
        /// Indica si el archivo contiene un flujo de audio.
        /// </summary>
        public bool TieneAudio => TotalStreamsAudio > 0;

        /// <summary>
        /// Versión MPEG detectada en el archivo de audio.
        /// </summary>
        public string VersionMpegAudio { get; set; }

        /// <summary>
        /// Capa MPEG detectada en el archivo de audio.
        /// </summary>
        public string CapaMpegAudio { get; set; }

        /// <summary>
        /// Modo de bitrate del audio: CBR o VBR.
        /// </summary>
        public string ModoBitrateAudio { get; set; }
    }
}