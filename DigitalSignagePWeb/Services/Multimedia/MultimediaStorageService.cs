using System;
using System.IO;
using System.Text.RegularExpressions;

namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Administra el almacenamiento físico de la Biblioteca Multimedia,
    /// incluyendo archivos temporales, publicación y limpieza.
    /// </summary>
    public sealed class MultimediaStorageService
    {
        private readonly MultimediaConfiguration _configuration;

        /// <summary>
        /// Inicializa el servicio de almacenamiento multimedia.
        /// </summary>
        /// <param name="configuration">
        /// Configuración de rutas multimedia.
        /// </param>
        public MultimediaStorageService(
            MultimediaConfiguration configuration)
        {
            _configuration = configuration
                ?? throw new ArgumentNullException(nameof(configuration));
        }

        /// <summary>
        /// Comprueba los permisos efectivos de lectura, escritura
        /// y eliminación en los directorios de almacenamiento.
        /// </summary>
        public void ValidarAlmacenamiento()
        {
            ValidarAccesoDirectorio(_configuration.StagingPath);
            ValidarAccesoDirectorio(_configuration.MediaPath);
            ValidarAccesoDirectorio(_configuration.LogsPath);
        }

        /// <summary>
        /// Obtiene el espacio disponible en la unidad de almacenamiento.
        /// </summary>
        /// <returns>Espacio disponible expresado en bytes.</returns>
        public long ObtenerEspacioDisponible()
        {
            string unidad = Path.GetPathRoot(
                _configuration.StoragePath);

            DriveInfo disco = new DriveInfo(unidad);

            if (!disco.IsReady)
            {
                throw new IOException(
                    $"La unidad de almacenamiento '{unidad}' no está disponible.");
            }

            return disco.AvailableFreeSpace;
        }

        /// <summary>
        /// Comprueba que exista espacio suficiente para una operación.
        /// </summary>
        /// <param name="bytesRequeridos">
        /// Cantidad de bytes necesarios para la operación.
        /// </param>
        public void ValidarEspacioDisponible(long bytesRequeridos)
        {
            if (bytesRequeridos <= 0)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(bytesRequeridos));
            }

            long espacioDisponible = ObtenerEspacioDisponible();

            if (espacioDisponible < bytesRequeridos)
            {
                throw new IOException(
                    "No existe espacio suficiente en el almacenamiento multimedia.");
            }
        }

        /// <summary>
        /// Genera un nombre físico único utilizando una extensión
        /// previamente autorizada por la configuración multimedia.
        /// </summary>
        /// <param name="extension">Extensión del archivo.</param>
        /// <returns>Nombre físico independiente del nombre original.</returns>
        /// <exception cref="ArgumentException">
        /// La extensión no cumple las condiciones de seguridad.
        /// </exception>
        public string GenerarNombreFisico(string extension)
        {
            if (string.IsNullOrWhiteSpace(extension))
            {
                throw new ArgumentException(
                    "La extensión del archivo es obligatoria.",
                    nameof(extension));
            }

            extension = extension.Trim()
                .TrimStart('.')
                .ToLowerInvariant();

            // Admitir únicamente caracteres seguros para la extensión.
            if (!Regex.IsMatch(extension, @"\A[a-z0-9]{1,16}\z"))
            {
                throw new ArgumentException(
                    $"La extensión '{extension}' no es válida.",
                    nameof(extension));
            }

            return $"{Guid.NewGuid():N}.{extension}";
        }

        /// <summary>
        /// Obtiene la ruta absoluta de un archivo temporal.
        /// </summary>
        /// <param name="nombreFisico">Nombre físico del archivo.</param>
        /// <returns>Ruta dentro del directorio staging.</returns>
        public string ObtenerRutaTemporal(string nombreFisico)
        {
            return ConstruirRutaSegura(
                _configuration.StagingPath,
                nombreFisico);
        }

        /// <summary>
        /// Obtiene la ruta absoluta de un archivo definitivo.
        /// </summary>
        /// <param name="nombreFisico">Nombre físico del archivo.</param>
        /// <returns>Ruta dentro del directorio media.</returns>
        public string ObtenerRutaDefinitiva(string nombreFisico)
        {
            return ConstruirRutaSegura(
                _configuration.MediaPath,
                nombreFisico);
        }

        /// <summary>
        /// Obtiene la ruta segura de la miniatura asociada
        /// a un archivo multimedia.
        /// </summary>
        /// <param name="nombreFisico">
        /// Nombre físico del archivo multimedia original.
        /// </param>
        /// <returns>Ruta absoluta de la miniatura JPEG.</returns>
        public string ObtenerRutaMiniatura(string nombreFisico)
        {
            // Validar previamente el nombre del archivo original.
            ObtenerRutaDefinitiva(nombreFisico);

            return ConstruirRutaSegura(
                _configuration.ThumbnailsPath,
                nombreFisico + ".jpg");
        }

        /// <summary>
        /// Publica un archivo previamente validado en el almacenamiento
        /// definitivo, sin sobrescribir archivos existentes.
        /// </summary>
        /// <param name="nombreFisico">Nombre físico del archivo.</param>
        /// <returns>Ruta absoluta del archivo publicado.</returns>
        public string PublicarArchivo(string nombreFisico)
        {
            string origen = ObtenerRutaTemporal(nombreFisico);
            string destino = ObtenerRutaDefinitiva(nombreFisico);

            if (!File.Exists(origen))
            {
                throw new FileNotFoundException(
                    "No se encontró el archivo temporal.",
                    origen);
            }

            // File.Move no permite sobrescribir archivos existentes
            // en .NET Framework.
            File.Move(origen, destino);

            return destino;
        }

        /// <summary>
        /// Elimina un archivo temporal cuando ya no es necesario.
        /// </summary>
        /// <param name="nombreFisico">
        /// Nombre físico del archivo temporal.
        /// </param>
        public void EliminarArchivoTemporal(string nombreFisico)
        {
            string ruta = ObtenerRutaTemporal(nombreFisico);

            File.Delete(ruta);
        }

        /// <summary>
        /// Construye una ruta restringida al directorio autorizado,
        /// impidiendo nombres que contengan rutas o desplazamientos.
        /// </summary>
        /// <param name="directorio">Directorio autorizado.</param>
        /// <param name="nombreFisico">Nombre físico del archivo.</param>
        /// <returns>Ruta absoluta validada.</returns>
        private static string ConstruirRutaSegura(string directorio, string nombreFisico)
        {
            if (string.IsNullOrWhiteSpace(nombreFisico)
                || nombreFisico == "."
                || nombreFisico == ".."
                || nombreFisico.EndsWith(".")
                || nombreFisico.EndsWith(" ")
                || nombreFisico.IndexOfAny(
                    Path.GetInvalidFileNameChars()) >= 0
                || Path.IsPathRooted(nombreFisico)
                || Path.GetFileName(nombreFisico) != nombreFisico)
            {
                throw new ArgumentException(
                    "El nombre físico del archivo no es válido.",
                    nameof(nombreFisico));
            }

            string raiz = Path.GetFullPath(directorio)
                .TrimEnd(
                    Path.DirectorySeparatorChar,
                    Path.AltDirectorySeparatorChar)
                + Path.DirectorySeparatorChar;

            string ruta = Path.GetFullPath(
                Path.Combine(raiz, nombreFisico));

            if (!ruta.StartsWith(
                raiz,
                StringComparison.OrdinalIgnoreCase))
            {
                throw new UnauthorizedAccessException(
                    "La ruta se encuentra fuera del almacenamiento autorizado.");
            }

            return ruta;
        }

        /// <summary>
        /// Verifica el acceso efectivo a un directorio mediante
        /// la creación, lectura y eliminación de un archivo de prueba.
        /// </summary>
        /// <param name="directorio">Directorio que se desea validar.</param>
        private static void ValidarAccesoDirectorio(string directorio)
        {
            string nombre = $".storage_test_{Guid.NewGuid():N}.tmp";

            string ruta = ConstruirRutaSegura(directorio, nombre);

            bool archivoCreado = false;

            try
            {
                using (FileStream stream = new FileStream(
                    ruta,
                    FileMode.CreateNew,
                    FileAccess.Write,
                    FileShare.None))
                {
                    archivoCreado = true;
                    stream.WriteByte(1);
                }

                using (FileStream stream = new FileStream(
                    ruta,
                    FileMode.Open,
                    FileAccess.Read,
                    FileShare.Read))
                {
                    if (stream.ReadByte() != 1)
                    {
                        throw new IOException(
                            "No fue posible verificar el archivo de prueba.");
                    }
                }
            }
            finally
            {
                if (archivoCreado)
                {
                    File.Delete(ruta);
                }
            }
        }
    }
}