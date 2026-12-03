using DigitalSignagePWeb.Models;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Configuration;

namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Coordina la carga, validación, publicación y registro de un archivo.
    /// Conserva evidencia de operaciones cuyo registro SQL no se confirmó.
    /// </summary>
    public sealed class MultimediaUploadService
    {
        private readonly MultimediaConfiguration _configuration;
        private readonly MultimediaStorageService _storageService;
        private readonly MultimediaValidationService _validationService;
        private static readonly SemaphoreSlim _controlCargas = CrearControlCargas();
        private readonly AccesoDatos _accesoDatos = new AccesoDatos();

        /// <summary>Inicializa el servicio con las dependencias existentes.</summary>
        /// <param name="configuration">Configuración de almacenamiento.</param>
        /// <param name="storageService">Servicio de almacenamiento físico.</param>
        /// <param name="validationService">Servicio de validación técnica.</param>
        public MultimediaUploadService(MultimediaConfiguration configuration, MultimediaStorageService storageService, MultimediaValidationService validationService)
        {
            _configuration = configuration ?? throw new ArgumentNullException(nameof(configuration));
            _storageService = storageService ?? throw new ArgumentNullException(nameof(storageService));
            _validationService = validationService ?? throw new ArgumentNullException(nameof(validationService));
        }

        /// <summary>
        /// Inicializa el límite de cargas multimedia simultáneas
        /// permitido por instancia de la aplicación.
        /// </summary>
        /// <returns>Semáforo compartido entre las solicitudes de carga.</returns>
        private static SemaphoreSlim CrearControlCargas()
        {
            int limite;

            if (!int.TryParse(ConfigurationManager.AppSettings["Multimedia:MaxConcurrentUploads"], out limite) || limite <= 0)
            {
                limite = 2;
            }

            return new SemaphoreSlim(limite, limite);
        }

        /// <summary>Procesa un archivo sin modificar su contenido original.</summary>
        /// <param name="contenido">Stream recibido; su propietario debe cerrarlo.</param>
        /// <param name="nombreArchivo">Nombre original del archivo.</param>
        /// <param name="tamanioBytes">Tamaño declarado por la solicitud.</param>
        /// <param name="idCarpeta">Carpeta destino; null representa la raíz.</param>
        /// <param name="idUsuario">Usuario autenticado responsable.</param>
        /// <param name="cancellationToken">Cancelación antes de publicar.</param>
        /// <returns>Resultado individual de la carga.</returns>
        public async Task<MultimediaUploadResult> SubirArchivoAsync(Stream contenido, string nombreArchivo, long tamanioBytes, int? idCarpeta, int idUsuario, CancellationToken cancellationToken = default(CancellationToken))
        {
            Stopwatch reloj = Stopwatch.StartNew();
            var resultado = new MultimediaUploadResult { Status = "ERROR", NombreArchivo = nombreArchivo };
            string nombreFisico = null;
            string rutaBitacora = null;
            bool temporalCreado = false;
            bool publicado = false;
            bool registroConfirmado = false;
            FileStream bitacora = null;
            bool permisoAdquirido = false;

            try
            {
                // Esperar hasta que exista un espacio de procesamiento disponible.
                await _controlCargas.WaitAsync(cancellationToken).ConfigureAwait(false);

                permisoAdquirido = true;

                if (contenido == null || !contenido.CanRead || tamanioBytes <= 0)
                    throw new ArgumentException("El archivo está vacío o no puede leerse.");
                if (idUsuario <= 0 || (idCarpeta.HasValue && idCarpeta.Value <= 0))
                    throw new ArgumentException("Usuario o carpeta no válidos.");

                nombreArchivo = Path.GetFileName(nombreArchivo ?? string.Empty).Trim();
                resultado.NombreArchivo = nombreArchivo;

                if (string.IsNullOrWhiteSpace(nombreArchivo) || nombreArchivo.Length > 255 || nombreArchivo.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
                    throw new ArgumentException("El nombre del archivo no es válido.");

                // Obtener la extensión del archivo original.
                string extension = Path.GetExtension(nombreArchivo).TrimStart('.').ToLowerInvariant();

                // Validar la autorización y el tamaño según el estándar vigente.
                _validationService.ValidarFormatoCarga(extension, tamanioBytes);

                // Consultar el identificador del formato mediante ADO.NET.
                int idFormato = ObtenerIdFormato(extension);

                // Verificar la capacidad del almacenamiento.
                _storageService.ValidarEspacioDisponible(tamanioBytes);

                // Generar la identidad física del archivo autorizado.
                nombreFisico = _storageService.GenerarNombreFisico(extension);

                string rutaTemporal = _storageService.ObtenerRutaTemporal(nombreFisico);

                // Copiar por bloques, sin cargar el archivo completo en memoria.
                using (var destino = new FileStream(rutaTemporal, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, true))
                {
                    temporalCreado = true;
                    byte[] buffer = new byte[81920];
                    long total = 0;
                    int leidos;
                    while ((leidos = await contenido.ReadAsync(buffer, 0, buffer.Length,
                        cancellationToken).ConfigureAwait(false)) > 0)
                    {
                        total = checked(total + leidos);
                        if (total > tamanioBytes)
                            throw new InvalidDataException("El tamaño recibido supera el declarado.");
                        await destino.WriteAsync(buffer, 0, leidos, cancellationToken).ConfigureAwait(false);
                    }
                    if (total != tamanioBytes)
                        throw new InvalidDataException("El tamaño recibido no coincide con el declarado.");
                    await destino.FlushAsync(cancellationToken).ConfigureAwait(false);
                    destino.Flush(true);
                }

                resultado.TamanioBytes = tamanioBytes;
                resultado.Validacion = await _validationService.ValidarArchivoAsync(rutaTemporal, cancellationToken).ConfigureAwait(false);
                if (!resultado.Validacion.EsValido)
                {
                    resultado.Status = "RECHAZADO";
                    resultado.Message = "El archivo incumple las validaciones técnicas multimedia.";
                    return resultado;
                }

                cancellationToken.ThrowIfCancellationRequested();
                resultado.HashSha256 = CalcularHash(rutaTemporal);
                resultado.NombreFisico = nombreFisico;
                string rutaRelativa = "media/" + nombreFisico;
                var parametros = ConstruirParametros(resultado, idCarpeta, idUsuario, idFormato, rutaRelativa);

                // Registrar la intención de carga y mantener un bloqueo exclusivo
                // hasta finalizar la publicación y el registro en SQL Server.
                rutaBitacora = Path.Combine(_configuration.LogsPath, nombreFisico + ".pending.json");

                bitacora = new FileStream(rutaBitacora, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.Delete);

                byte[] datos = Encoding.UTF8.GetBytes(JsonConvert.SerializeObject(parametros, Formatting.Indented));

                bitacora.Write(datos, 0, datos.Length);
                bitacora.Flush(true);

                cancellationToken.ThrowIfCancellationRequested();
                _storageService.PublicarArchivo(nombreFisico);
                publicado = true;

                // Una vez publicado, no cancelar el registro por desconexión del cliente.
                string respuesta = _accesoDatos.ExecuteProcedure(_accesoDatos.GCBibliotecaRegistrarArchivos, parametros);
                JObject registro = ObtenerRegistroUnico(respuesta);

                // SQL confirmó el rechazo y que la identidad física no está registrada.
                if (registro.Value<string>("Status") == "RECHAZADO")
                {
                    resultado.Message = registro.Value<string>("Message");
                    File.Delete(_storageService.ObtenerRutaDefinitiva(nombreFisico));
                    publicado = false;
                    resultado.Status = "RECHAZADO";
                    resultado.NombreFisico = null;
                    return resultado;
                }

                if (registro.Value<string>("Status") != "OK")
                    throw new InvalidDataException("SQL Server devolvió un estado de registro no reconocido.");

                long? idArchivo = registro.Value<long?>("id_archivo");
                if (!idArchivo.HasValue || idArchivo.Value <= 0 || registro.Value<string>("nombre_fisico") != nombreFisico || registro.Value<string>("ruta_relativa") != rutaRelativa || registro.Value<long?>("tamanio_bytes") != tamanioBytes || !string.Equals(registro.Value<string>("hash_sha256"), resultado.HashSha256, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("SQL Server no confirmó la identidad del archivo registrado.");

                registroConfirmado = true;
                resultado.IdArchivo = idArchivo;
                resultado.Data = registro.ToObject<Dictionary<string, object>>();
                resultado.Status = "OK";
                resultado.Message = "Archivo cargado correctamente.";
                return resultado;
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());
                resultado.Status = registroConfirmado ? "OK" : publicado ? "PENDIENTE_CONFIRMACION" : "ERROR";
                resultado.Message = ex.Message;
                if (publicado && !registroConfirmado)
                    resultado.Message += " El archivo físico se conserva para reconciliar su registro SQL.";
                return resultado;
            }
            finally
            {
                try
                {
                    // Limpiar el archivo temporal mientras la operación
                    // continúa protegida por el bloqueo de la bitácora.
                    if (temporalCreado)
                    {
                        _storageService.EliminarArchivoTemporal(nombreFisico);
                        temporalCreado = false;
                    }

                }
                catch (Exception ex)
                {
                    Trace.TraceError(ex.ToString());
                    resultado.Message += " Advertencia de limpieza: " + ex.Message;
                }


                try
                {
                    // Eliminar la bitácora únicamente cuando no exista
                    // incertidumbre sobre el registro del archivo.
                    if (bitacora != null &&
                        rutaBitacora != null &&
                        ((!publicado && !temporalCreado) || registroConfirmado))
                    {
                        File.Delete(rutaBitacora);
                    }
                }
                catch (Exception ex)
                {
                    Trace.TraceError(ex.ToString());
                    resultado.Message += " Advertencia de limpieza: " + ex.Message;
                }

                finally
                {
                    // Liberar el bloqueo después de solicitar la eliminación.
                    bitacora?.Dispose();
                }

                // Liberar el espacio para permitir el procesamiento
                // del siguiente archivo en espera.
                if (permisoAdquirido)
                {
                    _controlCargas.Release();
                }

                resultado.TiempoProcesamientoMs = reloj.ElapsedMilliseconds;
            }
        }

        /// <summary>Obtiene el identificador del formato desde el catálogo SQL.</summary>
        /// <param name="extension">Extensión sin punto.</param>
        /// <returns>Identificador del formato.</returns>
        private int ObtenerIdFormato(string extension)
        {
            string respuesta = _accesoDatos.ExecuteProcedure(_accesoDatos.GCBibliotecaObtenerFormatoArchivo, new Dictionary<string, string> { { "extension", extension } });
            int? id = ObtenerRegistroUnico(respuesta).Value<int?>("id_formato_archivo");
            if (!id.HasValue || id.Value <= 0)
                throw new InvalidDataException("No existe un formato válido para: " + extension);
            return id.Value;
        }

        /// <summary>Interpreta la respuesta de AccesoDatos sin ocultar errores SQL.</summary>
        /// <param name="respuesta">Respuesta JSON del procedimiento.</param>
        /// <returns>Único registro devuelto.</returns>
        private static JObject ObtenerRegistroUnico(string respuesta)
        {
            if (string.IsNullOrWhiteSpace(respuesta))
                throw new InvalidDataException("SQL Server no devolvió información.");
            if (respuesta.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException(respuesta);
            JArray registros = JArray.Parse(respuesta);
            if (registros.Count != 1 || !(registros[0] is JObject))
                throw new InvalidDataException("Se esperaba un único registro de SQL Server. Detalle: " + respuesta);
            return (JObject)registros[0];
        }

        /// <summary>Calcula SHA-256 del archivo físico sin cargarlo en memoria.</summary>
        /// <param name="ruta">Ruta del archivo validado.</param>
        /// <returns>Hash hexadecimal en minúsculas.</returns>
        private static string CalcularHash(string ruta)
        {
            using (var stream = File.OpenRead(ruta))
            using (var sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
        }

        /// <summary>Construye los parámetros del procedimiento de registro.</summary>
        /// <param name="resultado">Resultado de validación y almacenamiento.</param>
        /// <param name="idCarpeta">Carpeta destino.</param>
        /// <param name="idUsuario">Usuario autenticado.</param>
        /// <param name="idFormato">Formato recuperado de SQL.</param>
        /// <param name="rutaRelativa">Ruta relativa a StoragePath.</param>
        /// <returns>Parámetros compatibles con ExecuteProcedure.</returns>
        private static Dictionary<string, string> ConstruirParametros(MultimediaUploadResult resultado, int? idCarpeta, int idUsuario, int idFormato, string rutaRelativa)
        {
            var m = resultado.Validacion.Metadata;
            var a = resultado.Validacion.AnalisisAudio;
            return new Dictionary<string, string>
            {
                { "id_carpeta", Formatear(idCarpeta) },
                { "nombre", resultado.NombreArchivo },
                { "nombre_fisico", resultado.NombreFisico },
                { "ruta_relativa", rutaRelativa },
                { "id_formato_archivo", Formatear(idFormato) },
                { "tamanio_bytes", Formatear(resultado.TamanioBytes) },
                { "hash_sha256", resultado.HashSha256 },
                { "duracion_segundos", Formatear(m.DuracionSegundos) },
                { "ancho", Formatear(m.Ancho) },
                { "alto", Formatear(m.Alto) },
                { "codec_video", m.CodecVideo },
                { "codec_audio", m.CodecAudio },
                { "id_usuario", Formatear(idUsuario) },
                { "perfil_video", m.PerfilVideo },
                { "nivel_video", Formatear(m.NivelVideo) },
                { "fps", Formatear(m.Fps) },
                { "bitrate_video_kbps", Formatear(m.BitrateVideoKbps) },
                { "bitrate_pico_video_kbps", Formatear(m.BitratePicoVideoKbps) },
                { "profundidad_color", Formatear(m.ProfundidadColor) },
                { "formato_pixel", m.FormatoPixel },
                { "faststart", Formatear(m.Faststart) },
                { "perfil_audio", m.PerfilAudio },
                { "bitrate_audio_kbps", Formatear(m.BitrateAudioKbps) },
                { "frecuencia_audio_hz", Formatear(m.FrecuenciaAudioHz) },
                { "canales_audio", Formatear(m.CanalesAudio) },
                { "modo_bitrate_audio", m.ModoBitrateAudio },
                { "sonoridad_lufs", Formatear(a?.SonoridadLufs) },
                { "pico_verdadero_dbtp", Formatear(a?.PicoVerdaderoDbtp) },
                { "audio_normalizado", m.TieneAudio ? "0" : null },
                { "version_estandar", resultado.Validacion.VersionEstandar }
            };
        }

        /// <summary>Convierte valores a texto SQL independiente de la cultura.</summary>
        /// <param name="valor">Valor opcional.</param>
        /// <returns>Texto invariante o null para DBNull.</returns>
        private static string Formatear(object valor)
        {
            if (valor == null) return null;
            if (valor is bool) return (bool)valor ? "1" : "0";
            return Convert.ToString(valor, CultureInfo.InvariantCulture);
        }
    }
}
