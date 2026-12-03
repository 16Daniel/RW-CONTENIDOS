using Newtonsoft.Json.Linq;
using System.Collections.Generic;

namespace DigitalSignagePWeb.Models
{
    /// <summary>
    /// Representa el resultado individual de una operación
    /// de carga en la Biblioteca Multimedia.
    /// </summary>
    public sealed class MultimediaUploadResult
    {
        public string Status { get; set; }

        public string Message { get; set; }

        public string NombreArchivo { get; set; }

        public long? IdArchivo { get; set; }

        public string NombreFisico { get; set; }

        public long TamanioBytes { get; set; }

        public string HashSha256 { get; set; }

        public long TiempoProcesamientoMs { get; set; }

        public MultimediaValidationResult Validacion { get; set; }

        public Dictionary<string, object> Data { get; set; }
    }
}