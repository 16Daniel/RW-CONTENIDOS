using System;
using System.Configuration;
using System.IO;
using System.Globalization;

namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Centraliza la configuración del almacenamiento y las
    /// herramientas de procesamiento de la Biblioteca Multimedia.
    /// </summary>
    public sealed class MultimediaConfiguration
    {
        public string StoragePath { get; }
        public string MediaPath { get; }
        public string StagingPath { get; }
        public string LogsPath { get; }
        public string ThumbnailsPath { get; }
        public string FFmpegPath { get; }
        public string FFprobePath { get; }

        /// <summary>
        /// Tiempo máximo de ejecución de cada proceso de análisis,
        /// expresado en segundos.
        /// </summary>
        public int AnalysisTimeoutSeconds { get; }

        /// <summary>
        /// Tiempo máximo de ejecución de cada proceso de procesamiento
        /// multimedia, expresado en segundos.
        /// </summary>
        public int ProcessingTimeoutSeconds { get; }

        /// <summary>
        /// Número máximo de procesos multimedia simultáneos
        /// permitidos por instancia de la aplicación.
        /// </summary>
        public int MaxConcurrentProcesses { get; }

        /// <summary>
        /// Duración de la ventana deslizante utilizada
        /// para calcular el bitrate pico de video, en segundos.
        /// </summary>
        public int BitrateWindowSeconds { get; }


        /// <summary>
        /// Obtiene y valida las rutas, tiempos máximos de ejecución
        /// y límites de concurrencia configurados en Web.config.
        /// </summary>
        public MultimediaConfiguration()
        {
            // Obtener las rutas configuradas.
            StoragePath = ObtenerRuta("Multimedia:StoragePath");
            FFmpegPath = ObtenerRuta("Multimedia:FFmpegPath");
            FFprobePath = ObtenerRuta("Multimedia:FFprobePath");

            // Obtener los tiempos máximos de ejecución.
            AnalysisTimeoutSeconds = ObtenerConfiguracionEntera("Multimedia:AnalysisTimeoutSeconds");
            ProcessingTimeoutSeconds = ObtenerConfiguracionEntera("Multimedia:ProcessingTimeoutSeconds");

            // Obtener el límite de procesos simultáneos.
            MaxConcurrentProcesses = ObtenerConfiguracionEntera("Multimedia:MaxConcurrentProcesses");

            // Obtener la ventana de medición del bitrate pico.
            BitrateWindowSeconds = ObtenerConfiguracionEntera("Multimedia:BitrateWindowSeconds");

            // Construir las rutas de almacenamiento.
            MediaPath = Path.Combine(StoragePath, "media");
            StagingPath = Path.Combine(StoragePath, "staging");
            LogsPath = Path.Combine(StoragePath, "logs");
            ThumbnailsPath = Path.Combine(StoragePath, "thumbnails");

            // Validar la disponibilidad de directorios y ejecutables.
            ValidarConfiguracion();
        }

        /// <summary>
        /// Obtiene una ruta absoluta desde Web.config.
        /// </summary>
        /// <param name="clave">Clave de configuración.</param>
        /// <returns>Ruta absoluta normalizada.</returns>
        /// <exception cref="ConfigurationErrorsException">
        /// La configuración no existe o la ruta no es absoluta.
        /// </exception>
        private static string ObtenerRuta(string clave)
        {
            string ruta = ConfigurationManager.AppSettings[clave];

            if (string.IsNullOrWhiteSpace(ruta))
            {
                throw new ConfigurationErrorsException(
                    $"No se encuentra configurada la propiedad '{clave}'."
                );
            }

            ruta = ruta.Trim();

            if (!Path.IsPathRooted(ruta) ||
                string.IsNullOrEmpty(Path.GetPathRoot(ruta)) ||
                Path.GetPathRoot(ruta).Length < 3)
            {
                throw new ConfigurationErrorsException(
                    $"La propiedad '{clave}' debe contener una ruta absoluta."
                );
            }

            return Path.GetFullPath(ruta);
        }

        /// <summary>
        /// Comprueba la existencia de los directorios de almacenamiento
        /// y de los ejecutables requeridos.
        /// </summary>
        private void ValidarConfiguracion()
        {
            ValidarDirectorio(StoragePath);
            ValidarDirectorio(MediaPath);
            ValidarDirectorio(StagingPath);
            ValidarDirectorio(LogsPath);

            ValidarEjecutable(FFmpegPath);
            ValidarEjecutable(FFprobePath);
        }

        /// <summary>
        /// Comprueba que un directorio requerido exista.
        /// </summary>
        /// <param name="ruta">Ruta del directorio.</param>
        private static void ValidarDirectorio(string ruta)
        {
            if (!Directory.Exists(ruta))
            {
                throw new DirectoryNotFoundException(
                    $"No se encuentra disponible el directorio: {ruta}"
                );
            }
        }

        /// <summary>
        /// Comprueba que un ejecutable requerido exista.
        /// </summary>
        /// <param name="ruta">Ruta del ejecutable.</param>
        private static void ValidarEjecutable(string ruta)
        {
            if (!File.Exists(ruta))
            {
                throw new FileNotFoundException(
                    $"No se encuentra el ejecutable multimedia: {ruta}",
                    ruta
                );
            }
        }

        /// <summary>
        /// Obtiene y valida una configuración numérica entera positiva
        /// desde Web.config.
        /// </summary>
        /// <param name="clave">
        /// Nombre de la propiedad de configuración.
        /// </param>
        /// <returns>
        /// Valor entero positivo configurado.
        /// </returns>
        /// <exception cref="ConfigurationErrorsException">
        /// La propiedad no existe o contiene un valor no válido.
        /// </exception>
        private static int ObtenerConfiguracionEntera(string clave)
        {
            string valor = ConfigurationManager.AppSettings[clave];

            if (!int.TryParse(valor, NumberStyles.Integer, CultureInfo.InvariantCulture, out int resultado) || resultado <= 0)
            {
                throw new ConfigurationErrorsException(
                    $"La configuración '{clave}' debe contener " +
                    "un número entero positivo.");
            }

            return resultado;
        }
    }
}