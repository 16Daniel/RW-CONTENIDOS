using DigitalSignagePWeb.Models;
using DigitalSignagePWeb.Services.Multimedia;
using Newtonsoft.Json;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;
using System.Web;
using System.Web.Mvc;
using System.Web.SessionState;

namespace DigitalSignagePWeb.Controllers
{
    [Authorize]
    [SessionState(SessionStateBehavior.ReadOnly)]
    [OutputCache(NoStore = true, Duration = 0, VaryByParam = "None")]
    public class ContenidoController : Controller
    {
        /// <summary>
        ///Instancia de clase que permite el acceso a los datos del negocio
        /// </summary>
        AccesoDatos AccesoDatos = new AccesoDatos();

        #region Views

        // GET: BibliotecaMultimedia
        public ActionResult BibliotecaMultimedia()
        {
            return View();
        }

        #endregion

        #region Metodos Biblioteca Multimedia

        /// <summary>
        /// Consulta las carpetas y archivos de una ubicación de la Biblioteca Multimedia.
        /// </summary>
        /// <param name="id_carpeta">
        /// Identificador de la carpeta. NULL representa la raíz.
        /// </param>
        /// <returns>Contenido de la ubicación en formato JSON.</returns>
        [HttpGet]
        [Authorize]
        public JsonResult ObtenerContenidoBiblioteca(int? id_carpeta = null)
        {
            try
            {
                var parametros = new Dictionary<string, string>
                {
                    { "id_carpeta", id_carpeta?.ToString() }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaListarContenido,
                    parametros
                );

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                {
                    return Json(new
                        {
                            Status = "ERROR",
                            Message = resultado
                        }, JsonRequestBehavior.AllowGet);
                }

                var contenido = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                return Json(new
                    {
                        Status = "OK",
                        Data = contenido
                    }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                System.Diagnostics.Trace.TraceError(ex.ToString());

                return Json(new
                {
                    Status = "ERROR",
                    Message = ex.Message,
                    ExceptionMessage = ex.InnerException?.Message
                }, JsonRequestBehavior.AllowGet);
            }
        }

        /// <summary>
        /// Obtiene los niveles de navegación de una carpeta.
        /// </summary>
        /// <param name="id_carpeta">
        /// Identificador de la carpeta. NULL representa la raíz.
        /// </param>
        /// <returns>Niveles de navegación en formato JSON.</returns>
        [HttpGet]
        [Authorize]
        public JsonResult ObtenerRutaCarpeta(int? id_carpeta = null)
        {
            try
            {
                var parametros = new Dictionary<string, string>
                {
                    { "id_carpeta", id_carpeta?.ToString() }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaObtenerRutaCarpeta,
                    parametros
                );

                // Validar errores devueltos por SQL Server.
                if (resultado.StartsWith("Error:"))
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = resultado
                    }, JsonRequestBehavior.AllowGet);
                }

                // Deserializar los niveles de navegación.
                var niveles = JsonConvert.DeserializeObject
                    <List<Dictionary<string, object>>>(resultado);

                return Json(new
                {
                    Status = "OK",
                    Data = niveles
                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                return Json(new
                {
                    Status = "ERROR",
                    Message = ex.Message,
                    ExceptionMessage = ex.InnerException?.Message
                }, JsonRequestBehavior.AllowGet);
            }
        }

        /// <summary>
        /// Crea una carpeta o subcarpeta dentro de la Biblioteca Multimedia.
        /// Las reglas de negocio y concurrencia se validan en SQL Server.
        /// </summary>
        /// <param name="nombre">Nombre de la nueva carpeta.</param>
        /// <param name="id_carpeta_padre">
        /// Identificador de la carpeta padre. NULL representa la raíz.
        /// </param>
        /// <returns>Resultado de la creación y datos de la carpeta registrada.</returns>
        [HttpPost]
        [Authorize]
        public JsonResult CrearCarpeta(string nombre, int? id_carpeta_padre = null)
        {
            try
            {
                // Validar la sesión del usuario.
                if (Session["id_usuario"] == null ||
                    !int.TryParse(
                        Convert.ToString(Session["id_usuario"]),
                        out int idUsuario) ||
                    idUsuario <= 0)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "La sesión ha expirado o el usuario no es válido."
                    });
                }

                // Validar y normalizar el nombre de la carpeta.
                if (string.IsNullOrWhiteSpace(nombre))
                    throw new ArgumentException("El nombre de la carpeta es obligatorio.");

                nombre = nombre.Trim();

                if (nombre.Length > 200)
                    throw new ArgumentException("El nombre no puede exceder 200 caracteres.");

                // Validar el identificador de la carpeta padre.
                if (!ModelState.IsValidField("id_carpeta_padre") ||
                    (id_carpeta_padre.HasValue && id_carpeta_padre.Value <= 0))
                {
                    throw new ArgumentException(
                        "El identificador de la carpeta padre no es válido."
                    );
                }

                // Preparar los parámetros del procedimiento almacenado.
                var parametros = new Dictionary<string, string>
                {
                    { "nombre", nombre },
                    { "id_carpeta_padre", id_carpeta_padre?.ToString() },
                    { "id_usuario", idUsuario.ToString() }
                };

                // Registrar la nueva carpeta.
                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaCrearCarpetas,
                    parametros
                );

                // Validar la respuesta de SQL Server.
                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió información sobre la carpeta creada."
                    );

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                // Interpretar los datos de la carpeta registrada.
                var registros =
                    JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count != 1)
                    throw new InvalidOperationException(
                        "SQL Server no devolvió un resultado válido."
                    );

                var carpeta = registros[0];

                // Confirmar que se obtuvo un identificador válido.
                if (!carpeta.ContainsKey("id_carpeta") ||
                    !int.TryParse(
                        Convert.ToString(carpeta["id_carpeta"]),
                        out int idCarpeta) ||
                    idCarpeta <= 0)
                {
                    throw new InvalidOperationException(
                        "SQL Server no devolvió un identificador de carpeta válido."
                    );
                }

                return Json(new
                {
                    Status = "OK",
                    Message = "Carpeta creada correctamente.",
                    Data = carpeta
                });
            }
            catch (Exception ex)
            {
                System.Diagnostics.Trace.TraceError(ex.ToString());

                return Json(new
                {
                    Status = "ERROR",
                    Message = ex.Message,
                    ExceptionMessage = HttpContext.IsDebuggingEnabled
                        ? ex.InnerException?.Message
                        : null
                });
            }
        }

        /// <summary>
        /// Renombra una carpeta o subcarpeta de la Biblioteca Multimedia,
        /// conservando su identificador, ubicación y relaciones.
        /// </summary>
        /// <param name="id_carpeta">Identificador de la carpeta.</param>
        /// <param name="nombre">Nuevo nombre de la carpeta.</param>
        /// <returns>Resultado de la operación y datos de la carpeta actualizada.</returns>
        [HttpPost]
        [Authorize]
        public JsonResult RenombrarCarpeta(int id_carpeta, string nombre)
        {
            try
            {
                // Validar la sesión del usuario.
                if (Session["id_usuario"] == null ||
                    !int.TryParse(
                        Convert.ToString(Session["id_usuario"]),
                        out int idUsuario) ||
                    idUsuario <= 0)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "La sesión ha expirado o el usuario no es válido."
                    });
                }

                // Validar el identificador de la carpeta.
                if (!ModelState.IsValidField("id_carpeta") || id_carpeta <= 0)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "El identificador de la carpeta no es válido."
                    });
                }

                // Validar y normalizar el nuevo nombre.
                if (string.IsNullOrWhiteSpace(nombre))
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "El nombre de la carpeta es obligatorio."
                    });
                }

                nombre = nombre.Trim();

                if (nombre.Length > 200)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "El nombre no puede exceder 200 caracteres."
                    });
                }

                // Preparar los parámetros del procedimiento almacenado.
                var parametros = new Dictionary<string, string>
                {
                    { "id_carpeta", id_carpeta.ToString() },
                    { "nombre", nombre },
                    { "id_usuario", idUsuario.ToString() }
                };

                // Ejecutar el renombrado de la carpeta.
                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaRenombrarCarpetas,
                    parametros
                );

                // Validar la respuesta de SQL Server.
                if (string.IsNullOrWhiteSpace(resultado))
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "SQL Server no devolvió información sobre la carpeta."
                    });
                }

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = resultado
                    });
                }

                // Interpretar los datos de la carpeta actualizada.
                var registros = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count != 1)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "SQL Server no devolvió un resultado válido."
                    });
                }

                var carpeta = registros[0];

                // Verificar que el resultado corresponda a la carpeta solicitada.
                if (!carpeta.ContainsKey("id_carpeta") ||
                    !int.TryParse(
                        Convert.ToString(carpeta["id_carpeta"]),
                        out int idCarpetaResultado) ||
                    idCarpetaResultado != id_carpeta)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "El identificador de la carpeta devuelta no coincide con el solicitado."
                    });
                }

                return Json(new
                {
                    Status = "OK",
                    Message = "Operación realizada correctamente.",
                    Data = carpeta
                });
            }
            catch (Exception ex)
            {
                System.Diagnostics.Trace.TraceError(ex.ToString());

                return Json(new
                {
                    Status = "ERROR",
                    Message = ex.Message,
                    ExceptionMessage = HttpContext.IsDebuggingEnabled
                        ? ex.InnerException?.Message
                        : null
                });
            }
        }

       
        // Eliminar esto
        /// <summary>
        /// Ejecuta las pruebas de validación técnica multimedia
        /// utilizando las configuraciones vigentes de SQL Server.
        /// No modifica ni normaliza los archivos originales.
        /// </summary>
        /// <returns>
        /// Resultado individual de cada archivo, incumplimientos
        /// técnicos y tiempos de procesamiento.
        /// </returns>
        [HttpGet]
        [Authorize]
        public async Task<JsonResult> ValidarMetadataMultimedia()
        {
            Stopwatch stopwatchGeneral = Stopwatch.StartNew();

            try
            {
                // Inicializar la configuración de infraestructura.
                var configuration = new MultimediaConfiguration();

                var processService = new MultimediaProcessService(configuration);

                // Recuperar las configuraciones técnicas una sola vez.
                var technicalConfigurationService = new MultimediaTechnicalConfigurationService();

                var configuracionesTecnicas = technicalConfigurationService.ObtenerConfiguraciones();

                // Inicializar los servicios multimedia.
                var metadataService = new MultimediaMetadataService(processService, configuracionesTecnicas);

                var audioService = new MultimediaAudioService(processService);

                var validationService = new MultimediaValidationService(metadataService, audioService, configuracionesTecnicas);

                // Obtener la carpeta de archivos de pruebas.
                string rutaPruebas = Path.Combine(Directory.GetParent(configuration.StoragePath).FullName, "Pruebas");

                if (!Directory.Exists(rutaPruebas))
                {
                    throw new DirectoryNotFoundException(
                        $"No se encontró la carpeta de pruebas: {rutaPruebas}");
                }

                // Obtener todos los archivos del directorio principal.
                // No filtrar por formatos permitidos, ya que también
                // necesitamos comprobar el rechazo de formatos incompatibles.
                string[] archivos = Directory.GetFiles(rutaPruebas);

                if (archivos.Length == 0)
                {
                    throw new InvalidOperationException(
                        "No se encontraron archivos multimedia para validar.");
                }

                var resultados = new List<object>();

                int aceptados = 0;
                int rechazados = 0;
                int errores = 0;

                // Validar cada archivo de manera independiente.
                foreach (string archivo in archivos)
                {
                    Stopwatch stopwatch = Stopwatch.StartNew();

                    try
                    {
                        MultimediaValidationResult resultado = await validationService.ValidarArchivoAsync(archivo);

                        stopwatch.Stop();

                        if (resultado.EsValido)
                        {
                            aceptados++;
                        }
                        else
                        {
                            rechazados++;
                        }

                        resultados.Add(new
                        {
                            Archivo = Path.GetFileName(archivo),

                            Status = resultado.EsValido ? "ACEPTADO" : "RECHAZADO",

                            TiempoAnalisisMs = stopwatch.ElapsedMilliseconds,
                            resultado.EsValido,
                            resultado.ValidacionCompleta,
                            resultado.IdConfiguracionMultimedia,
                            resultado.VersionEstandar,
                            resultado.TotalErrores,
                            resultado.Errores,
                            resultado.ValidacionesOmitidas,
                            resultado.Metadata,
                            resultado.AnalisisAudio
                        });
                    }
                    catch (Exception ex)
                    {
                        stopwatch.Stop();

                        Trace.TraceError(ex.ToString());

                        resultados.Add(new
                        {
                            Archivo = Path.GetFileName(archivo),
                            Status = "ERROR",
                            TiempoAnalisisMs = stopwatch.ElapsedMilliseconds,
                            Message = ex.Message,
                            Detail = ex.InnerException?.Message
                        });

                        errores++;
                    }
                }

                stopwatchGeneral.Stop();

                // Devolver el resultado general del lote.
                return Json(new
                {
                    Status = errores == 0 ? "OK" : "ERROR",
                    TotalArchivos = archivos.Length,
                    Aceptados = aceptados,
                    Rechazados = rechazados,
                    Errores = errores,
                    TiempoTotalMs = stopwatchGeneral.ElapsedMilliseconds,
                    Data = resultados

                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                stopwatchGeneral.Stop();

                Trace.TraceError(ex.ToString());

                return Json(new
                {
                    Status = "ERROR",
                    Message = ex.Message,
                    Detail = ex.InnerException?.Message,
                    TiempoTotalMs = stopwatchGeneral.ElapsedMilliseconds

                }, JsonRequestBehavior.AllowGet);
            }
        }


        /// <summary>
        /// Recibe un archivo multimedia, ejecuta las validaciones
        /// técnicas y registra el archivo aceptado en la biblioteca.
        /// </summary>
        /// <param name="archivo">Archivo multimedia recibido.</param>
        /// <param name="id_carpeta">Carpeta destino; null representa la raíz.</param>
        /// <returns>Resultado detallado de la operación de carga.</returns>
        [HttpPost]
        [Authorize]
        public async Task<JsonResult> SubirArchivoMultimedia(HttpPostedFileBase archivo, int? id_carpeta = null)
        {
            try
            {
                // Validar usuario autenticado.
                int idUsuario;

                if (!int.TryParse(
                    Convert.ToString(Session["id_usuario"]),
                    out idUsuario) || idUsuario <= 0)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "No se encontró un usuario válido en la sesión."
                    });
                }

                // Validar archivo recibido.
                if (archivo == null || archivo.ContentLength <= 0)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "Debe proporcionar un archivo multimedia válido."
                    });
                }

                // Normalizar la carpeta raíz.
                if (id_carpeta == 0)
                {
                    id_carpeta = null;
                }

                if (id_carpeta.HasValue && id_carpeta.Value < 0)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "El identificador de carpeta no es válido."
                    });
                }

                // Inicializar configuración y servicios multimedia.
                var configuration = new MultimediaConfiguration();

                var storageService = new MultimediaStorageService(configuration);

                var processService = new MultimediaProcessService(configuration);

                var technicalConfigurationService = new MultimediaTechnicalConfigurationService();

                var configuracionesTecnicas = technicalConfigurationService.ObtenerConfiguraciones();

                var metadataService = new MultimediaMetadataService(processService, configuracionesTecnicas);

                var audioService = new MultimediaAudioService(processService);

                var validationService = new MultimediaValidationService(metadataService, audioService, configuracionesTecnicas);

                var uploadService = new MultimediaUploadService(configuration, storageService, validationService);

                // Ejecutar el proceso completo de carga.
                MultimediaUploadResult resultado = await uploadService.SubirArchivoAsync(archivo.InputStream, archivo.FileName, archivo.ContentLength, id_carpeta, idUsuario);

                return Json(resultado);
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

                return Json(new
                {
                    Status = "ERROR",
                    Message = ex.Message
                });
            }
        }

        /// <summary>
        /// Ejecuta manualmente la reconciliación de operaciones
        /// multimedia pendientes. Exclusivo para pruebas de desarrollo.
        /// </summary>
        /// <returns>Resultado de la ejecución del servicio.</returns>
        [HttpPost]
        [Authorize]
        public JsonResult ProbarReconciliacionMultimedia()
        {
            try
            {
                if (!HttpContext.IsDebuggingEnabled)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "Operación disponible únicamente en desarrollo."
                    });
                }

                var configuration = new MultimediaConfiguration();

                var storageService =
                    new MultimediaStorageService(configuration);

                var reconciliationService =
                    new MultimediaReconciliationService(
                        configuration,
                        storageService);

                reconciliationService.ReconciliarPendientes();

                return Json(new
                {
                    Status = "OK",
                    Message = "Recorrido de reconciliación finalizado. Consulte las trazas para conocer los resultados individuales."
                });
            }
            catch (Exception ex)
            {
                System.Diagnostics.Trace.TraceError(ex.ToString());

                return Json(new
                {
                    Status = "ERROR",
                    Message = ex.Message
                });
            }
        }

        /// <summary>
        /// Obtiene los formatos multimedia permitidos de acuerdo
        /// con las configuraciones técnicas vigentes en SQL Server.
        /// </summary>
        /// <returns>
        /// Tipos de archivo, extensiones permitidas y tamaño máximo autorizado.
        /// </returns>
        [HttpGet]
        [Authorize]
        public JsonResult ObtenerFormatosMultimedia()
        {
            try
            {
                var servicio = new MultimediaTechnicalConfigurationService();

                // Consultar las configuraciones y Stored Procedure.
                var configuraciones = servicio.ObtenerConfiguraciones();

                var formatos = new List<object>();

                foreach (var configuracion in configuraciones)
                {
                    var extensiones = new HashSet<string>(
                        StringComparer.OrdinalIgnoreCase);

                    // Separar y normalizar las extensiones configuradas en SQL Server.
                    foreach (string formato in configuracion.FormatosPermitidos.Split(','))
                    {
                        string extension = formato.Trim()
                            .TrimStart('.')
                            .ToLowerInvariant();

                        if (!string.IsNullOrWhiteSpace(extension))
                        {
                            extensiones.Add(extension);
                        }
                    }

                    if (extensiones.Count == 0)
                    {
                        throw new InvalidOperationException(
                            $"No existen extensiones válidas para el tipo de archivo " +
                            $"{configuracion.IdTipoArchivo}.");
                    }

                    // Exponer únicamente la información requerida por el frontend.
                    formatos.Add(new
                    {
                        IdTipoArchivo = configuracion.IdTipoArchivo,
                        FormatosPermitidos = new List<string>(extensiones),
                        TamanioMaximoBytes = configuracion.TamanioMaximoBytes
                    });
                }

                return Json(new
                {
                    Status = "OK",
                    Data = formatos

                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                System.Diagnostics.Trace.TraceError(ex.ToString());

                return Json(new
                {
                    Status = "ERROR",
                    Message = ex.Message,
                    ExceptionMessage = HttpContext.IsDebuggingEnabled
                        ? ex.InnerException?.Message
                        : null

                }, JsonRequestBehavior.AllowGet);
            }
        }



        #endregion
    }
}