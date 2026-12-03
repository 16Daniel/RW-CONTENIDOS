namespace DigitalSignagePWeb.Models
{
    /// <summary>
    /// Representa el incumplimiento de un parámetro
    /// del estándar técnico multimedia.
    /// </summary>
    public sealed class MultimediaValidationError
    {
        /// <summary>
        /// Categoría técnica del parámetro evaluado.
        /// </summary>
        public string Categoria { get; set; }

        /// <summary>
        /// Nombre del parámetro que incumple el estándar.
        /// </summary>
        public string Parametro { get; set; }

        /// <summary>
        /// Valor detectado en el archivo multimedia.
        /// </summary>
        public string ValorDetectado { get; set; }

        /// <summary>
        /// Valor o rango permitido por el estándar vigente.
        /// </summary>
        public string ValorPermitido { get; set; }

        /// <summary>
        /// Descripción específica del motivo del rechazo.
        /// </summary>
        public string Motivo { get; set; }
    }
}