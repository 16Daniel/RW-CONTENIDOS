using System.Collections.Generic;

namespace DigitalSignagePWeb.Models
{
    /// <summary>
    /// Contiene el resultado de la validación técnica
    /// de un archivo multimedia.
    /// </summary>
    public sealed class MultimediaValidationResult
    {
        public string NombreArchivo { get; set; }

        public int IdConfiguracionMultimedia { get; set; }

        public string VersionEstandar { get; set; }

        public MultimediaMetadata Metadata { get; set; }

        public MultimediaAudioAnalysisResult AnalisisAudio { get; set; }

        public bool ValidacionCompleta { get; set; }

        public List<MultimediaValidationError> Errores { get; }
            = new List<MultimediaValidationError>();

        public List<string> ValidacionesOmitidas { get; }
            = new List<string>();

        /// <summary>
        /// Indica si el archivo completó satisfactoriamente
        /// todas las validaciones requeridas.
        /// </summary>
        public bool EsValido
        {
            get
            {
                return ValidacionCompleta && Errores.Count == 0;
            }
        }

        /// <summary>
        /// Cantidad de incumplimientos técnicos detectados.
        /// </summary>
        public int TotalErrores
        {
            get
            {
                return Errores.Count;
            }
        }
    }
}