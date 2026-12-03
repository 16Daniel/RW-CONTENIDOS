using System;
using Newtonsoft.Json;

namespace DigitalSignagePWeb.Models
{
    /// <summary>
    /// Representa la configuración técnica multimedia definida
    /// en SQL Server para un tipo de archivo y versión del estándar.
    /// </summary>
    public sealed class MultimediaTechnicalConfiguration
    {
        #region Identificación

        [JsonProperty("id_configuracion_multimedia")]
        public int IdConfiguracionMultimedia { get; set; }

        [JsonProperty("id_tipo_archivo")]
        public int IdTipoArchivo { get; set; }

        [JsonProperty("version_estandar")]
        public string VersionEstandar { get; set; }

        [JsonProperty("descripcion")]
        public string Descripcion { get; set; }

        #endregion

        #region Configuración general

        [JsonProperty("formatos_permitidos")]
        public string FormatosPermitidos { get; set; }

        [JsonProperty("tamanio_maximo_bytes")]
        public long? TamanioMaximoBytes { get; set; }

        [JsonProperty("duracion_minima_segundos")]
        public decimal? DuracionMinimaSegundos { get; set; }

        [JsonProperty("duracion_maxima_segundos")]
        public decimal? DuracionMaximaSegundos { get; set; }

        #endregion

        #region Resolución

        [JsonProperty("ancho_minimo")]
        public int? AnchoMinimo { get; set; }

        [JsonProperty("ancho_maximo")]
        public int? AnchoMaximo { get; set; }

        [JsonProperty("alto_minimo")]
        public int? AltoMinimo { get; set; }

        [JsonProperty("alto_maximo")]
        public int? AltoMaximo { get; set; }

        [JsonProperty("validar_ancho_minimo")]
        public bool ValidarAnchoMinimo { get; set; }

        [JsonProperty("validar_ancho_maximo")]
        public bool ValidarAnchoMaximo { get; set; }

        [JsonProperty("validar_alto_minimo")]
        public bool ValidarAltoMinimo { get; set; }

        [JsonProperty("validar_alto_maximo")]
        public bool ValidarAltoMaximo { get; set; }

        #endregion

        #region Códec, perfil y nivel de video

        [JsonProperty("codecs_video_permitidos")]
        public string CodecsVideoPermitidos { get; set; }

        [JsonProperty("perfiles_video_permitidos")]
        public string PerfilesVideoPermitidos { get; set; }

        [JsonProperty("nivel_video_minimo")]
        public decimal? NivelVideoMinimo { get; set; }

        [JsonProperty("nivel_video_maximo")]
        public decimal? NivelVideoMaximo { get; set; }

        [JsonProperty("validar_nivel_video_minimo")]
        public bool ValidarNivelVideoMinimo { get; set; }

        [JsonProperty("validar_nivel_video_maximo")]
        public bool ValidarNivelVideoMaximo { get; set; }

        #endregion

        #region Cuadros por segundo

        [JsonProperty("fps_minimo")]
        public decimal? FpsMinimo { get; set; }

        [JsonProperty("fps_maximo")]
        public decimal? FpsMaximo { get; set; }

        [JsonProperty("validar_fps_minimo")]
        public bool ValidarFpsMinimo { get; set; }

        [JsonProperty("validar_fps_maximo")]
        public bool ValidarFpsMaximo { get; set; }

        #endregion

        #region Bitrate promedio de video

        [JsonProperty("bitrate_video_minimo_kbps")]
        public decimal? BitrateVideoMinimoKbps { get; set; }

        [JsonProperty("bitrate_video_maximo_kbps")]
        public decimal? BitrateVideoMaximoKbps { get; set; }

        [JsonProperty("validar_bitrate_video_minimo")]
        public bool ValidarBitrateVideoMinimo { get; set; }

        [JsonProperty("validar_bitrate_video_maximo")]
        public bool ValidarBitrateVideoMaximo { get; set; }

        #endregion

        #region Bitrate pico de video

        [JsonProperty("bitrate_pico_video_minimo_kbps")]
        public decimal? BitratePicoVideoMinimoKbps { get; set; }

        [JsonProperty("bitrate_pico_video_maximo_kbps")]
        public decimal? BitratePicoVideoMaximoKbps { get; set; }

        [JsonProperty("ventana_bitrate_video_segundos")]
        public int? VentanaBitrateVideoSegundos { get; set; }

        [JsonProperty("validar_bitrate_pico_video_minimo")]
        public bool ValidarBitratePicoVideoMinimo { get; set; }

        [JsonProperty("validar_bitrate_pico_video_maximo")]
        public bool ValidarBitratePicoVideoMaximo { get; set; }

        #endregion

        #region Color y estructura de video

        [JsonProperty("profundidades_color_permitidas")]
        public string ProfundidadesColorPermitidas { get; set; }

        [JsonProperty("formatos_pixel_permitidos")]
        public string FormatosPixelPermitidos { get; set; }

        [JsonProperty("faststart_obligatorio")]
        public bool? FaststartObligatorio { get; set; }

        #endregion

        #region Imagen

        [JsonProperty("codecs_imagen_permitidos")]
        public string CodecsImagenPermitidos { get; set; }

        #endregion

        #region Configuración de audio

        [JsonProperty("audio_obligatorio")]
        public bool? AudioObligatorio { get; set; }

        [JsonProperty("codecs_audio_permitidos")]
        public string CodecsAudioPermitidos { get; set; }

        [JsonProperty("perfiles_audio_permitidos")]
        public string PerfilesAudioPermitidos { get; set; }

        [JsonProperty("versiones_mpeg_audio_permitidas")]
        public string VersionesMpegAudioPermitidas { get; set; }

        [JsonProperty("capas_mpeg_audio_permitidas")]
        public string CapasMpegAudioPermitidas { get; set; }

        #endregion

        #region Bitrate de audio

        [JsonProperty("bitrate_audio_minimo_kbps")]
        public decimal? BitrateAudioMinimoKbps { get; set; }

        [JsonProperty("bitrate_audio_maximo_kbps")]
        public decimal? BitrateAudioMaximoKbps { get; set; }

        [JsonProperty("validar_bitrate_audio_minimo")]
        public bool ValidarBitrateAudioMinimo { get; set; }

        [JsonProperty("validar_bitrate_audio_maximo")]
        public bool ValidarBitrateAudioMaximo { get; set; }

        [JsonProperty("decimales_redondeo_bitrate_audio")]
        public byte? DecimalesRedondeoBitrateAudio { get; set; }

        [JsonProperty("modos_bitrate_audio_permitidos")]
        public string ModosBitrateAudioPermitidos { get; set; }

        #endregion

        #region Frecuencias y canales

        [JsonProperty("frecuencias_audio_permitidas")]
        public string FrecuenciasAudioPermitidas { get; set; }

        [JsonProperty("canales_audio_permitidos")]
        public string CanalesAudioPermitidos { get; set; }

        #endregion

        #region Sonoridad

        [JsonProperty("sonoridad_minima_lufs")]
        public decimal? SonoridadMinimaLufs { get; set; }

        [JsonProperty("sonoridad_maxima_lufs")]
        public decimal? SonoridadMaximaLufs { get; set; }

        [JsonProperty("sonoridad_objetivo_lufs")]
        public decimal? SonoridadObjetivoLufs { get; set; }

        [JsonProperty("validar_sonoridad_minima")]
        public bool ValidarSonoridadMinima { get; set; }

        [JsonProperty("validar_sonoridad_maxima")]
        public bool ValidarSonoridadMaxima { get; set; }

        #endregion

        #region Pico verdadero

        [JsonProperty("pico_verdadero_minimo_dbtp")]
        public decimal? PicoVerdaderoMinimoDbtp { get; set; }

        [JsonProperty("pico_verdadero_maximo_dbtp")]
        public decimal? PicoVerdaderoMaximoDbtp { get; set; }

        [JsonProperty("validar_pico_verdadero_minimo")]
        public bool ValidarPicoVerdaderoMinimo { get; set; }

        [JsonProperty("validar_pico_verdadero_maximo")]
        public bool ValidarPicoVerdaderoMaximo { get; set; }

        #endregion

        #region Normalización de audio

        [JsonProperty("normalizacion_audio_habilitada")]
        public bool? NormalizacionAudioHabilitada { get; set; }

        #endregion

        #region Control de streams

        [JsonProperty("streams_video_maximos")]
        public int? StreamsVideoMaximos { get; set; }

        [JsonProperty("streams_audio_maximos")]
        public int? StreamsAudioMaximos { get; set; }

        [JsonProperty("permitir_streams_adicionales")]
        public bool? PermitirStreamsAdicionales { get; set; }

        #endregion

        #region Vigencia

        [JsonProperty("habilitado")]
        public bool Habilitado { get; set; }

        [JsonProperty("vigente")]
        public bool Vigente { get; set; }

        [JsonProperty("fecha_inicio_vigencia")]
        public DateTime? FechaInicioVigencia { get; set; }

        [JsonProperty("fecha_fin_vigencia")]
        public DateTime? FechaFinVigencia { get; set; }

        #endregion
    }
}