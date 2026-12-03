using System;
using System.Collections.Generic;
using System.Linq;
using System.Web;

namespace DigitalSignagePWeb.Models
{
    /// <summary>
    /// Representa el resultado del análisis de sonoridad
    /// de un archivo multimedia.
    /// </summary>
    public sealed class MultimediaAudioAnalysisResult
    {
        /// <summary>
        /// Sonoridad integrada del audio en LUFS.
        /// </summary>
        public decimal SonoridadLufs { get; set; }

        /// <summary>
        /// Pico verdadero del audio en dBTP.
        /// </summary>
        public decimal PicoVerdaderoDbtp { get; set; }

        /// <summary>
        /// Rango dinámico de sonoridad en LU.
        /// </summary>
        public decimal RangoSonoridadLu { get; set; }

        /// <summary>
        /// Umbral de sonoridad utilizado durante el análisis.
        /// </summary>
        public decimal UmbralSonoridadLufs { get; set; }

        /// <summary>
        /// Compensación calculada por FFmpeg para la normalización.
        /// </summary>
        public decimal? CompensacionDb { get; set; }
    }
}