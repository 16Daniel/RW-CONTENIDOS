using System;
using System.Collections.Generic;
using System.Linq;
using System.Web;

namespace DigitalSignagePWeb.Models
{
    /// <summary>
    /// Información requerida para iniciar un intento de sincronización.
    /// </summary>
    public class PlayerContenidoIniciarSincronizacionRequest
    {
        public long version_objetivo { get; set; }

        public string periodo_objetivo { get; set; }

        public int? total_archivos { get; set; }

        public long? total_bytes { get; set; }
    }

    /// <summary>
    /// Información requerida para solicitar una autorización de descarga.
    /// </summary>
    public class PlayerContenidoSolicitarDescargaRequest
    {
        public long version_objetivo { get; set; }

        public int total_archivos { get; set; }

        public long total_bytes { get; set; }

        public Guid id_intento_sincronizacion { get; set; }
    }

    /// <summary>
    /// Identifica la autorización de descarga que debe renovarse.
    /// </summary>
    public class PlayerContenidoRenovarDescargaRequest
    {
        public Guid token_descarga { get; set; }
    }

    /// <summary>
    /// Información reportada durante el ciclo de sincronización.
    /// </summary>
    public class PlayerContenidoReportarSincronizacionRequest
    {
        public Guid id_intento_sincronizacion { get; set; }

        public long version_contenido { get; set; }

        public string periodo { get; set; }

        public string evento { get; set; }

        public int? archivos_descargados { get; set; }

        public long? bytes_descargados { get; set; }

        public Guid? token_descarga { get; set; }

        public string mensaje_error { get; set; }
    }
}