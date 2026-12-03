using DigitalSignagePWeb.Models;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Threading;

namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Recupera operaciones multimedia cuyo registro en SQL Server
    /// no pudo confirmarse durante el proceso de carga.
    /// </summary>
    public sealed class MultimediaReconciliationService
    {
        private readonly MultimediaConfiguration _configuration;
        private readonly MultimediaStorageService _storageService;
        private readonly AccesoDatos _accesoDatos = new AccesoDatos();
        private static int _reconciliando = 0;

        /// <summary>
        /// Inicializa el servicio de reconciliación multimedia.
        /// </summary>
        /// <param name="configuration">
        /// Configuración del almacenamiento multimedia.
        /// </param>
        /// <param name="storageService">
        /// Servicio de almacenamiento físico.
        /// </param>
        public MultimediaReconciliationService(MultimediaConfiguration configuration, MultimediaStorageService storageService)
        {
            _configuration = configuration
                ?? throw new ArgumentNullException(nameof(configuration));

            _storageService = storageService
                ?? throw new ArgumentNullException(nameof(storageService));
        }

        /// <summary>
        /// Procesa las bitácoras pendientes de reconciliación.
        /// Una operación fallida no interrumpe las demás.
        /// </summary>
        public void ReconciliarPendientes()
        {
            if (!Directory.Exists(_configuration.LogsPath))
                throw new DirectoryNotFoundException(
                    "No existe el directorio de bitácoras multimedia.");

            foreach (string rutaBitacora in Directory.EnumerateFiles(_configuration.LogsPath, "*.pending.json", SearchOption.TopDirectoryOnly))
            {
                try
                {
                    ReconciliarArchivo(rutaBitacora);
                }
                catch (Exception ex)
                {
                    Trace.TraceError(
                        "Error de reconciliación multimedia. Bitácora: {0}. Detalle: {1}",
                        rutaBitacora,
                        ex.ToString());
                }
            }
        }

        /// <summary>
        /// Recupera una operación individual, verificando su identidad
        /// física antes de solicitar el registro en SQL Server.
        /// </summary>
        /// <param name="rutaBitacora">
        /// Ruta absoluta de la bitácora pendiente.
        /// </param>
        private void ReconciliarArchivo(string rutaBitacora)
        {
            FileStream bitacora;

            try
            {
                // Obtener acceso exclusivo. Si la carga continúa activa,
                // la bitácora permanecerá bloqueada.
                bitacora = new FileStream(rutaBitacora, FileMode.Open, FileAccess.ReadWrite, FileShare.None);
            }
            catch (FileNotFoundException)
            {
                // La operación pudo finalizar antes de abrir la bitácora.
                return;
            }
            catch (IOException ex) when (
                (ex.HResult & 0xFFFF) == 32 ||
                (ex.HResult & 0xFFFF) == 33)
            {
                // Otra operación mantiene bloqueada la bitácora.
                return;
            }

            bool eliminarBitacora = false;

            using (bitacora)
            {
                Dictionary<string, string> parametros;

                using (var lector = new StreamReader(bitacora, System.Text.Encoding.UTF8, true, 4096, true))
                {
                    parametros = JsonConvert.DeserializeObject<Dictionary<string, string>>(lector.ReadToEnd());
                }

                if (parametros == null)
                    throw new InvalidDataException(
                        "La bitácora no contiene parámetros válidos.");

                string nombreFisico = ObtenerParametro(parametros, "nombre_fisico");

                string rutaRelativa = ObtenerParametro(parametros, "ruta_relativa");

                string hashEsperado = ObtenerParametro(parametros, "hash_sha256");

                string tamanio = ObtenerParametro(parametros, "tamanio_bytes");

                // Confirmar que la bitácora pertenece al archivo indicado.
                if (!string.Equals(Path.GetFileName(rutaBitacora), nombreFisico + ".pending.json", StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidDataException(
                        "La identidad de la bitácora no coincide con el archivo.");
                }

                if (rutaRelativa != "media/" + nombreFisico)
                    throw new InvalidDataException(
                        "La ruta relativa de la bitácora no es válida.");

                long tamanioEsperado;

                if (!long.TryParse(tamanio, NumberStyles.None, CultureInfo.InvariantCulture, out tamanioEsperado) || tamanioEsperado <= 0)
                {
                    throw new InvalidDataException(
                        "El tamaño registrado en la bitácora no es válido.");
                }

                string rutaDefinitiva =
                    _storageService.ObtenerRutaDefinitiva(nombreFisico);

                string rutaTemporal = _storageService.ObtenerRutaTemporal(nombreFisico);

                bool existeDefinitivo = File.Exists(rutaDefinitiva);
                bool existeTemporal = File.Exists(rutaTemporal);

                if (existeDefinitivo && existeTemporal)
                    throw new InvalidDataException(
                        "Existen simultáneamente archivos en staging y media.");

                if (!existeDefinitivo && !existeTemporal)
                    throw new FileNotFoundException(
                        "No se encontró el archivo físico asociado a la bitácora.");

                // Recuperar una operación interrumpida antes de publicar.
                if (!existeDefinitivo && existeTemporal)
                {
                    ValidarIntegridad(rutaTemporal, tamanioEsperado, hashEsperado);

                    _storageService.PublicarArchivo(nombreFisico);
                }

                // Verificar el archivo definitivo antes del registro SQL.
                ValidarIntegridad(rutaDefinitiva, tamanioEsperado, hashEsperado);

                string respuesta = _accesoDatos.ExecuteProcedure(_accesoDatos.GCBibliotecaRegistrarArchivos, parametros);

                JObject registro = ObtenerRegistroUnico(respuesta);

                string status = registro.Value<string>("Status");

                if (status == "OK")
                {
                    long? idArchivo = registro.Value<long?>("id_archivo");

                    if (!idArchivo.HasValue || idArchivo.Value <= 0 || registro.Value<string>("nombre_fisico") != nombreFisico || registro.Value<string>("ruta_relativa") != rutaRelativa ||
                        registro.Value<long?>("tamanio_bytes") != tamanioEsperado ||
                        !string.Equals(
                            registro.Value<string>("hash_sha256"),
                            hashEsperado,
                            StringComparison.OrdinalIgnoreCase))
                    {
                        throw new InvalidDataException(
                            "SQL Server no confirmó la identidad del archivo.");
                    }

                    eliminarBitacora = true;

                    Trace.TraceInformation("Archivo reconciliado correctamente. ID: {0}. Archivo: {1}", idArchivo.Value, nombreFisico);
                }
                else if (status == "RECHAZADO")
                {
                    // Conservar evidencia de los rechazos durante esta
                    // primera etapa de recuperación.
                    Trace.TraceWarning(
                        "Reconciliación rechazada. Archivo: {0}. Código: {1}. Motivo: {2}",
                        nombreFisico,
                        registro.Value<int?>("CodigoError"),
                        registro.Value<string>("Message"));
                }
                else
                {
                    throw new InvalidDataException(
                        "Estado de reconciliación no reconocido: " + status);
                }
            }

            // Eliminar únicamente después de confirmar el registro SQL.
            if (eliminarBitacora)
                File.Delete(rutaBitacora);
        }

        /// <summary>
        /// Obtiene un parámetro obligatorio de la bitácora.
        /// </summary>
        /// <param name="parametros">Parámetros de registro SQL.</param>
        /// <param name="nombre">Nombre del parámetro.</param>
        /// <returns>Valor del parámetro solicitado.</returns>
        private static string ObtenerParametro(Dictionary<string, string> parametros, string nombre)
        {
            string valor;

            if (!parametros.TryGetValue(nombre, out valor) || string.IsNullOrWhiteSpace(valor))
            {
                throw new InvalidDataException(
                    "La bitácora no contiene el parámetro obligatorio: " + nombre);
            }

            return valor;
        }

        /// <summary>
        /// Comprueba el tamaño y SHA-256 del archivo físico.
        /// </summary>
        /// <param name="ruta">Ruta absoluta del archivo.</param>
        /// <param name="tamanioEsperado">Tamaño original en bytes.</param>
        /// <param name="hashEsperado">SHA-256 original.</param>
        private static void ValidarIntegridad(string ruta, long tamanioEsperado, string hashEsperado)
        {
            using (var stream = new FileStream(ruta, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                if (stream.Length != tamanioEsperado)
                    throw new InvalidDataException(
                        "El tamaño del archivo no coincide con la bitácora.");

                using (var sha = SHA256.Create())
                {
                    string hashActual = BitConverter
                        .ToString(sha.ComputeHash(stream))
                        .Replace("-", "")
                        .ToLowerInvariant();

                    if (!string.Equals(
                        hashActual,
                        hashEsperado,
                        StringComparison.OrdinalIgnoreCase))
                    {
                        throw new InvalidDataException(
                            "El hash SHA-256 del archivo no coincide con la bitácora.");
                    }
                }
            }
        }

        /// <summary>
        /// Interpreta la respuesta de SQL Server conservando
        /// los detalles originales de cualquier error.
        /// </summary>
        /// <param name="respuesta">Respuesta de AccesoDatos.</param>
        /// <returns>Registro individual devuelto por SQL Server.</returns>
        private static JObject ObtenerRegistroUnico(string respuesta)
        {
            if (string.IsNullOrWhiteSpace(respuesta))
                throw new InvalidDataException(
                    "SQL Server no devolvió información.");

            if (respuesta.StartsWith(
                "Error:",
                StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidDataException(respuesta);
            }

            JArray registros = JArray.Parse(respuesta);

            if (registros.Count != 1 || !(registros[0] is JObject))
                throw new InvalidDataException(
                    "Respuesta SQL inesperada. Detalle: " + respuesta);

            return (JObject)registros[0];
        }
    }
}