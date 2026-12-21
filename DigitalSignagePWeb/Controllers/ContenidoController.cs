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
using System.Globalization;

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

        // GET: PlaylistMultimedia
        public ActionResult PlaylistMultimedia()
        {
            return View();
        }

        // GET: ProgramacionContenidosMultimedia
        public ActionResult ProgramacionContenidosMultimedia()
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
        /// Busca archivos y carpetas en toda la Biblioteca Multimedia,
        /// aplicando filtros opcionales mediante SQL Server.
        /// </summary>
        /// <param name="busqueda">Nombre parcial o ruta lógica.</param>
        /// <param name="id_tipo_elemento">Tipo de elemento opcional.</param>
        /// <param name="id_tipo_archivo">Tipo multimedia opcional.</param>
        /// <param name="id_formato_archivo">Formato multimedia opcional.</param>
        /// <returns>Resultados de la búsqueda en formato JSON.</returns>
        [HttpGet]
        [Authorize]
        public JsonResult BuscarContenidoBiblioteca(string busqueda = null, int? id_tipo_elemento = null, int? id_tipo_archivo = null, int? id_formato_archivo = null)
        {
            try
            {
                busqueda = string.IsNullOrWhiteSpace(busqueda) ? null : busqueda.Trim();

                if (busqueda != null && busqueda.Length > 500)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "La búsqueda no puede superar los 500 caracteres."
                    }, JsonRequestBehavior.AllowGet);
                }

                var parametros = new Dictionary<string, string>
                {
                    { "busqueda", busqueda },
                    { "id_tipo_elemento", id_tipo_elemento?.ToString() },
                    { "id_tipo_archivo", id_tipo_archivo?.ToString() },
                    { "id_formato_archivo", id_formato_archivo?.ToString() },
                    { "max_resultados", "500" }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaBuscarContenido,
                    parametros
                );

                if (string.IsNullOrWhiteSpace(resultado))
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "El procedimiento no devolvió una respuesta."
                    }, JsonRequestBehavior.AllowGet);
                }

                if (resultado.StartsWith(
                    "Error:", StringComparison.OrdinalIgnoreCase))
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = resultado
                    }, JsonRequestBehavior.AllowGet);
                }

                var datos = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                return Json(new
                {
                    Status = "OK",
                    Data = datos,
                    LimiteAlcanzado = datos != null && datos.Count >= 500
                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                return Json(new
                {
                    Status = "ERROR",
                    Message = ex.Message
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

        /// <summary>
        /// Modifica el nombre visible de un archivo multimedia,
        /// conservando su extensión, almacenamiento físico y relaciones.
        /// </summary>
        /// <param name="id_archivo">Identificador del archivo multimedia.</param>
        /// <param name="nuevo_nombre">Nuevo nombre incluyendo su extensión.</param>
        /// <returns>Resultado de la operación en formato JSON.</returns>
        [HttpPost]
        [Authorize]
        public JsonResult RenombrarArchivo(long id_archivo, string nuevo_nombre)
        {
            try
            {
                // Validar la sesión del usuario.
                if (!int.TryParse(Convert.ToString(Session["id_usuario"]), out int idUsuario) || idUsuario <= 0)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "La sesión del usuario no es válida."
                    });
                }

                // Validar el identificador del archivo.
                if (!ModelState.IsValid || id_archivo <= 0)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "El identificador del archivo no es válido."
                    });
                }

                // Validar el nuevo nombre.
                nuevo_nombre = nuevo_nombre?.Trim();

                if (string.IsNullOrWhiteSpace(nuevo_nombre))
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "El nombre del archivo es obligatorio."
                    });
                }

                if (nuevo_nombre.Length > 255)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "El nombre no puede exceder 255 caracteres."
                    });
                }

                if (nuevo_nombre.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "El nombre contiene caracteres no permitidos."
                    });
                }

                // Validar que exista un nombre y una extensión.
                if (string.IsNullOrWhiteSpace(Path.GetFileNameWithoutExtension(nuevo_nombre)) || string.IsNullOrWhiteSpace(Path.GetExtension(nuevo_nombre)))
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "El archivo debe contener un nombre y una extensión válida."
                    });
                }

                // Preparar los parámetros del procedimiento almacenado.
                var parametros = new Dictionary<string, string>
                {
                    { "id_archivo", id_archivo.ToString() },
                    { "nuevo_nombre", nuevo_nombre },
                    { "id_usuario", idUsuario.ToString() }
                };

                // Ejecutar el renombrado del archivo.
                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaRenombrarArchivos,
                    parametros
                );

                // Validar la respuesta de SQL Server.
                if (string.IsNullOrWhiteSpace(resultado))
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "SQL Server no devolvió información sobre el archivo."
                    });
                }

                if (resultado.StartsWith(
                        "Error:", StringComparison.OrdinalIgnoreCase))
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = resultado
                    });
                }

                // Interpretar los datos del archivo actualizado.
                var registros = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count != 1)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "SQL Server no devolvió un resultado válido."
                    });
                }

                var archivo = registros[0];

                // Verificar que el resultado corresponda al archivo solicitado.
                if (!archivo.ContainsKey("id_archivo") || !long.TryParse(Convert.ToString(archivo["id_archivo"]), out long idArchivoResultado) || idArchivoResultado != id_archivo)
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = "El identificador del archivo devuelto no coincide con el solicitado."
                    });
                }

                return Json(new
                {
                    Status = "OK",
                    Message = "Archivo renombrado correctamente.",
                    Data = archivo
                });
            }
            catch (Exception ex)
            {
                System.Diagnostics.Trace.TraceError(ex.ToString());

                return Json(new
                {
                    Status = "ERROR",
                    Message = HttpContext.IsDebuggingEnabled
                        ? ex.Message
                        : "No fue posible renombrar el archivo.",
                    ExceptionMessage = HttpContext.IsDebuggingEnabled
                        ? ex.InnerException?.Message
                        : null
                });
            }
        }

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

        /// <summary>
        /// Recupera o genera la miniatura persistente de un archivo
        /// multimedia disponible en la Biblioteca Multimedia.
        /// </summary>
        /// <param name="id_archivo">
        /// Identificador del archivo multimedia.
        /// </param>
        /// <returns>
        /// Miniatura JPEG o resultado detallado del error.
        /// </returns>
        [HttpGet]
        [Authorize]
        public async Task<ActionResult> ObtenerMiniaturaMultimedia(long id_archivo)
        {
            try
            {
                // Validar la sesión del usuario.
                if (!int.TryParse(Convert.ToString(Session["id_usuario"]), out int idUsuario) || idUsuario <= 0)
                {
                    Response.StatusCode = 401;
                    Response.SuppressFormsAuthenticationRedirect = true;

                    throw new UnauthorizedAccessException(
                        "No se encontró un usuario válido en la sesión.");
                }

                // Validar el identificador recibido.
                if (!ModelState.IsValidField("id_archivo") || id_archivo <= 0)
                {
                    Response.StatusCode = 400;

                    throw new ArgumentException(
                        "El identificador del archivo no es válido.");
                }

                // Consultar la información registrada del archivo.
                var parametros = new Dictionary<string, string>
                {
                    { "id_archivo", id_archivo.ToString() }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaObtenerDetalleArchivo,
                    parametros
                );

                // Validar la respuesta de SQL Server.
                if (string.IsNullOrWhiteSpace(resultado))
                {
                    throw new InvalidOperationException(
                        "SQL Server no devolvió información del archivo.");
                }

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidOperationException(resultado);
                }

                var registros = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count != 1)
                {
                    Response.StatusCode = 404;

                    throw new InvalidOperationException(
                        "No se encontró el archivo multimedia solicitado.");
                }

                var archivo = registros[0];

                // Confirmar que el registro corresponde al archivo solicitado.
                if (!archivo.ContainsKey("id_archivo") || !long.TryParse(Convert.ToString(archivo["id_archivo"]), out long idArchivoResultado) || idArchivoResultado != id_archivo)
                {
                    throw new InvalidOperationException(
                        "El identificador devuelto no coincide con el solicitado.");
                }

                string tipoArchivo = Convert.ToString(archivo["tipo_archivo"]);
                string nombreFisico = Convert.ToString(archivo["nombre_fisico"]);

                // Generar miniaturas exclusivamente para imágenes y videos.
                if (!string.Equals(tipoArchivo, "IMAGEN", StringComparison.OrdinalIgnoreCase) &&
                    !string.Equals(tipoArchivo, "VIDEO", StringComparison.OrdinalIgnoreCase))
                {
                    Response.StatusCode = 400;

                    throw new InvalidOperationException(
                        $"El tipo de archivo '{tipoArchivo}' no admite miniaturas.");
                }

                if (string.IsNullOrWhiteSpace(nombreFisico))
                {
                    throw new InvalidOperationException(
                        "El archivo no tiene un nombre físico registrado.");
                }

                // Inicializar únicamente los servicios requeridos.
                var configuration = new MultimediaConfiguration();

                var storageService = new MultimediaStorageService(configuration);

                var processService = new MultimediaProcessService(configuration);

                var thumbnailService = new MultimediaThumbnailService(configuration, storageService, processService);

                // Recuperar o generar la miniatura persistente.
                string rutaMiniatura = await thumbnailService.ObtenerMiniaturaAsync(nombreFisico);

                // Entregar directamente el archivo JPEG.
                return File(rutaMiniatura, "image/jpeg");
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

                if (Response.StatusCode < 400)
                {
                    Response.StatusCode = 500;
                }

                Response.TrySkipIisCustomErrors = true;

                return Json(new
                {
                    Status = "ERROR",
                    Message = HttpContext.IsDebuggingEnabled
                        ? ex.Message
                        : "No fue posible recuperar la miniatura multimedia.",
                    ExceptionMessage = HttpContext.IsDebuggingEnabled
                        ? ex.InnerException?.Message
                        : null

                }, JsonRequestBehavior.AllowGet);
            }
        }

        /// <summary>
        /// Permite visualizar y reproducir archivos multimedia originales,
        /// utilizando transferencias parciales HTTP Range cuando se soliciten.
        /// </summary>
        /// <param name="id_archivo">
        /// Identificador del archivo multimedia registrado.
        /// </param>
        /// <returns>
        /// Contenido multimedia completo, parcial o resultado del error.
        /// </returns>
        [HttpGet]
        [Authorize]
        public ActionResult ObtenerVistaPreviaMultimedia(long id_archivo)
        {
            try
            {
                // Validar la sesión del usuario.
                if (!int.TryParse(Convert.ToString(Session["id_usuario"]), out int idUsuario) || idUsuario <= 0)
                {
                    Response.StatusCode = 401;
                    Response.SuppressFormsAuthenticationRedirect = true;

                    throw new UnauthorizedAccessException(
                        "No se encontró un usuario válido en la sesión.");
                }

                // Validar el identificador solicitado.
                if (!ModelState.IsValidField("id_archivo") || id_archivo <= 0)
                {
                    Response.StatusCode = 400;

                    throw new ArgumentException("El identificador del archivo no es válido.");
                }

                // Consultar la información registrada del archivo.
                var parametros = new Dictionary<string, string>
                {
                    { "id_archivo", id_archivo.ToString() }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaObtenerDetalleArchivo,
                    parametros
                );

                if (string.IsNullOrWhiteSpace(resultado))
                {
                    throw new InvalidOperationException(
                        "SQL Server no devolvió información del archivo.");
                }

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidOperationException(resultado);
                }

                var registros = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count != 1)
                {
                    Response.StatusCode = 404;

                    throw new InvalidOperationException(
                        "No se encontró el archivo multimedia solicitado.");
                }

                var archivo = registros[0];

                // Confirmar que el registro corresponde al archivo solicitado.
                if (!archivo.ContainsKey("id_archivo") || !long.TryParse(Convert.ToString(archivo["id_archivo"]), out long idArchivoResultado) || idArchivoResultado != id_archivo)
                {
                    throw new InvalidOperationException(
                        "El identificador devuelto no coincide con el solicitado.");
                }

                string tipoArchivo = Convert.ToString(archivo["tipo_archivo"]).Trim().ToUpperInvariant();

                string nombreFisico = Convert.ToString(archivo["nombre_fisico"]);

                string mimeType = Convert.ToString(archivo["mime_type"]).Trim().ToLowerInvariant();

                // Validar los formatos compatibles con la reproducción web.
                bool formatoValido = (tipoArchivo == "IMAGEN" && (mimeType == "image/jpeg" || mimeType == "image/png")) || (tipoArchivo == "VIDEO" && mimeType == "video/mp4") || (tipoArchivo == "AUDIO" && mimeType == "audio/mpeg");

                if (!formatoValido)
                {
                    Response.StatusCode = 415;

                    throw new InvalidOperationException(
                        $"El formato '{mimeType}' no admite vista previa.");
                }

                // Resolver la ubicación física mediante el servicio existente.
                var configuration = new MultimediaConfiguration();

                var storageService = new MultimediaStorageService(configuration);

                string rutaArchivo = storageService.ObtenerRutaDefinitiva(nombreFisico);

                var informacionArchivo = new FileInfo(rutaArchivo);

                if (!informacionArchivo.Exists)
                {
                    Response.StatusCode = 404;

                    throw new FileNotFoundException(
                        "No se encontró el archivo multimedia original.");
                }

                long tamanioArchivo = informacionArchivo.Length;

                if (tamanioArchivo <= 0)
                {
                    throw new IOException(
                        "El archivo multimedia se encuentra vacío.");
                }

                // Determinar el segmento solicitado por el navegador.
                long inicio = 0;
                long fin = tamanioArchivo - 1;

                string rango = Request.Headers["Range"];

                bool respuestaParcial = false;

                // Procesar rangos individuales. Los rangos múltiples
                // se atienden mediante una respuesta completa.
                if (!string.IsNullOrWhiteSpace(rango) && string.IsNullOrWhiteSpace(Request.Headers["If-Range"]) && rango.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase) && !rango.Contains(","))
                {
                    respuestaParcial = ObtenerRangoMultimedia(rango, tamanioArchivo, out inicio, out fin);

                    if (!respuestaParcial)
                    {
                        Response.StatusCode = 416;
                        Response.TrySkipIisCustomErrors = true;

                        Response.AddHeader("Content-Range", $"bytes */{tamanioArchivo}");

                        return new EmptyResult();
                    }
                }

                long longitud = fin - inicio + 1;

                // Preparar la respuesta sin almacenar el archivo
                // completo en la memoria administrada del servidor.
                Response.BufferOutput = true;
                Response.ContentType = mimeType;

                Response.AddHeader("Accept-Ranges", "bytes");
                Response.AddHeader("Content-Disposition", "inline");
                Response.AddHeader("X-Content-Type-Options", "nosniff");
                Response.AddHeader("Content-Length", longitud.ToString());

                if (respuestaParcial)
                {
                    Response.StatusCode = 206;

                    Response.AddHeader("Content-Range", $"bytes {inicio}-{fin}/{tamanioArchivo}");
                }
                else
                {
                    Response.StatusCode = 200;
                }

                // Transferir únicamente el segmento solicitado,
                // utilizando un búfer de tamaño fijo de 64 KB.
                const int tamanioBuffer = 64 * 1024;

                using (var stream = new FileStream(rutaArchivo, FileMode.Open, FileAccess.Read, FileShare.Read, tamanioBuffer))
                {
                    stream.Seek(inicio, SeekOrigin.Begin);

                    byte[] buffer = new byte[tamanioBuffer];

                    long bytesRestantes = longitud;

                    while (bytesRestantes > 0)
                    {
                        // Detener la transferencia si el cliente se desconecta.
                        if (!Response.IsClientConnected)
                        {
                            break;
                        }

                        int bytesSolicitados = (int)Math.Min(buffer.Length, bytesRestantes);

                        int bytesLeidos = stream.Read(buffer, 0, bytesSolicitados);

                        if (bytesLeidos == 0)
                        {
                            throw new EndOfStreamException(
                                "El archivo terminó antes de completar el rango solicitado.");
                        }

                        Response.OutputStream.Write(buffer, 0, bytesLeidos);

                        bytesRestantes -= bytesLeidos;
                    }
                }

                return new EmptyResult();
            }
            catch (HttpException ex) when (ex.ErrorCode == unchecked((int)0x800703E3) || ex.ErrorCode == unchecked((int)0x800704CD))
            {
                // El cliente canceló la transferencia multimedia.
                // Puede ocurrir al cambiar la posición de reproducción
                // o al cerrar el reproductor.
                Trace.TraceInformation(
                    $"Transferencia multimedia cancelada por el cliente. " +
                    $"Archivo: {id_archivo}. " +
                    $"Código: 0x{ex.ErrorCode:X8}");

                return new EmptyResult();
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

                // Si la transferencia ya comenzó, no intentar agregar
                // una respuesta JSON al contenido multimedia.
                if (Response.HeadersWritten)
                {
                    throw;
                }

                Response.Clear();
                Response.ClearHeaders();
                Response.BufferOutput = true;

                if (Response.StatusCode < 400)
                {
                    Response.StatusCode = 500;
                }

                Response.TrySkipIisCustomErrors = true;
                Response.SuppressFormsAuthenticationRedirect = true;

                return Json(new
                {
                    Status = "ERROR",
                    Message = HttpContext.IsDebuggingEnabled
                        ? ex.Message
                        : "No fue posible recuperar el archivo multimedia.",
                    ExceptionMessage = HttpContext.IsDebuggingEnabled
                        ? ex.InnerException?.Message
                        : null

                }, JsonRequestBehavior.AllowGet);
            }
        }

        /// <summary>
        /// Interpreta y valida un rango individual de bytes solicitado
        /// mediante el encabezado HTTP Range.
        /// </summary>
        /// <param name="rango">Encabezado HTTP Range.</param>
        /// <param name="tamanioArchivo">Tamaño total del archivo.</param>
        /// <param name="inicio">Posición inicial del segmento.</param>
        /// <param name="fin">Posición final inclusiva del segmento.</param>
        /// <returns>
        /// True cuando el rango solicitado es válido.
        /// </returns>
        private static bool ObtenerRangoMultimedia(string rango, long tamanioArchivo, out long inicio, out long fin)
        {
            inicio = 0;
            fin = tamanioArchivo - 1;

            if (tamanioArchivo <= 0 || string.IsNullOrWhiteSpace(rango) || !rango.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }

            string[] limites = rango.Substring(6).Trim().Split('-');

            if (limites.Length != 2)
            {
                return false;
            }

            // Rango de sufijo: bytes=-500.
            // Solicita los últimos 500 bytes del archivo.
            if (string.IsNullOrWhiteSpace(limites[0]))
            {
                if (!long.TryParse(limites[1], out long cantidad) ||
                    cantidad <= 0)
                {
                    return false;
                }

                inicio = tamanioArchivo - Math.Min(cantidad, tamanioArchivo);

                return true;
            }

            // Validar la posición inicial.
            if (!long.TryParse(limites[0], out inicio) || inicio < 0 || inicio >= tamanioArchivo)
            {
                return false;
            }

            // Rango abierto: bytes=500-.
            // Solicita desde la posición indicada hasta el final.
            if (string.IsNullOrWhiteSpace(limites[1]))
            {
                return true;
            }

            // Rango cerrado: bytes=500-999.
            if (!long.TryParse(limites[1], out fin) || fin < inicio)
            {
                return false;
            }

            fin = Math.Min(fin, tamanioArchivo - 1);

            return true;
        }

        /// <summary>
        /// Permite descargar el archivo multimedia original conservando
        /// su nombre registrado y extensión, mediante transferencia física.
        /// </summary>
        /// <param name="id_archivo">
        /// Identificador del archivo multimedia.
        /// </param>
        /// <returns>
        /// Archivo original para descarga o resultado detallado del error.
        /// </returns>
        [HttpGet]
        [Authorize]
        public ActionResult DescargarArchivoMultimedia(long id_archivo)
        {
            try
            {
                // Validar la sesión del usuario.
                if (!int.TryParse(Convert.ToString(Session["id_usuario"]), out int idUsuario) || idUsuario <= 0)
                {
                    Response.StatusCode = 401;
                    Response.SuppressFormsAuthenticationRedirect = true;

                    throw new UnauthorizedAccessException(
                        "No se encontró un usuario válido en la sesión.");
                }

                // Validar el identificador solicitado.
                if (!ModelState.IsValidField("id_archivo") || id_archivo <= 0)
                {
                    Response.StatusCode = 400;

                    throw new ArgumentException(
                        "El identificador del archivo no es válido.");
                }

                // Consultar la información registrada del archivo.
                var parametros = new Dictionary<string, string>
                {
                    { "id_archivo", id_archivo.ToString() }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaObtenerDetalleArchivo,
                    parametros
                );

                // Validar la respuesta de SQL Server.
                if (string.IsNullOrWhiteSpace(resultado))
                {
                    throw new InvalidOperationException(
                        "SQL Server no devolvió información del archivo.");
                }

                if (resultado.StartsWith(
                    "Error:", StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidOperationException(resultado);
                }

                var registros = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count != 1)
                {
                    Response.StatusCode = 404;

                    throw new InvalidOperationException(
                        "No se encontró el archivo multimedia solicitado.");
                }

                var archivo = registros[0];

                // Confirmar que el registro corresponde al archivo solicitado.
                if (!archivo.ContainsKey("id_archivo") || !long.TryParse(Convert.ToString(archivo["id_archivo"]), out long idArchivoResultado) || idArchivoResultado != id_archivo)
                {
                    throw new InvalidOperationException(
                        "El identificador devuelto no coincide con el solicitado.");
                }

                // Recuperar el nombre lógico y el nombre físico.
                string nombreArchivo = Convert.ToString(archivo["nombre"]);
                string nombreFisico = Convert.ToString(archivo["nombre_fisico"]);

                if (string.IsNullOrWhiteSpace(nombreArchivo) ||
                    string.IsNullOrWhiteSpace(nombreFisico))
                {
                    throw new InvalidOperationException(
                        "El archivo no tiene nombres válidos registrados.");
                }

                // Validar el nombre que recibirá el navegador.
                if (nombreArchivo.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || nombreArchivo == "." || nombreArchivo == "..")
                {
                    throw new InvalidOperationException(
                        "El nombre registrado del archivo no es válido.");
                }

                // Resolver la ubicación física mediante el servicio existente.
                var configuration = new MultimediaConfiguration();

                var storageService = new MultimediaStorageService(configuration);

                string rutaArchivo = storageService.ObtenerRutaDefinitiva(nombreFisico);

                var informacionArchivo = new FileInfo(rutaArchivo);

                if (!informacionArchivo.Exists)
                {
                    Response.StatusCode = 404;

                    throw new FileNotFoundException(
                        "No se encontró el archivo multimedia original.");
                }

                if (informacionArchivo.Length <= 0)
                {
                    throw new IOException(
                        "El archivo multimedia se encuentra vacío.");
                }

                // Evitar almacenar la respuesta completa en memoria.
                Response.BufferOutput = false;

                Response.AddHeader("X-Content-Type-Options", "nosniff");

                // Delegar la transferencia física a ASP.NET MVC.
                // El nombre de descarga se establece mediante Content-Disposition.
                return File(rutaArchivo, "application/octet-stream", nombreArchivo
                );
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

                if (Response.StatusCode < 400)
                {
                    Response.StatusCode = 500;
                }

                Response.TrySkipIisCustomErrors = true;
                Response.SuppressFormsAuthenticationRedirect = true;

                return Json(new
                {
                    Status = "ERROR",
                    Message = HttpContext.IsDebuggingEnabled
                        ? ex.Message
                        : "No fue posible descargar el archivo multimedia.",
                    ExceptionMessage = HttpContext.IsDebuggingEnabled
                        ? ex.InnerException?.Message
                        : null

                }, JsonRequestBehavior.AllowGet);
            }
        }

        /// <summary>
        /// Cambia la ubicación lógica de un archivo o carpeta,
        /// conservando su identidad, contenido y almacenamiento físico.
        /// </summary>
        /// <param name="id_elemento">Identificador del elemento.</param>
        /// <param name="tipo_elemento">ARCHIVO o CARPETA.</param>
        /// <param name="id_carpeta_destino">Identificador del destino; NULL representa la raíz.</param>
        /// <returns>Resultado de la operación en formato JSON.</returns>
        [HttpPost]
        [Authorize]
        public JsonResult MoverElemento(long id_elemento, string tipo_elemento, int? id_carpeta_destino)
        {
            try
            {
                // Validar la sesión del usuario.
                if (!int.TryParse(Convert.ToString(Session["id_usuario"]), out int idUsuario) || idUsuario <= 0)
                {
                    throw new UnauthorizedAccessException(
                        "La sesión del usuario no es válida.");
                }

                // Validar los parámetros recibidos.
                if (!ModelState.IsValid || id_elemento <= 0)
                {
                    throw new ArgumentException(
                        "El identificador del elemento o del destino no es válido.");
                }

                tipo_elemento = tipo_elemento?.Trim().ToUpperInvariant();

                if (tipo_elemento != "ARCHIVO" && tipo_elemento != "CARPETA")
                {
                    throw new ArgumentException(
                        "El tipo de elemento no es válido.");
                }

                bool esCarpeta = tipo_elemento == "CARPETA";

                if (id_carpeta_destino.HasValue && id_carpeta_destino.Value <= 0)
                {
                    throw new ArgumentException(
                        "La carpeta destino no es válida.");
                }

                if (esCarpeta && id_elemento > int.MaxValue)
                {
                    throw new ArgumentException(
                        "El identificador de la carpeta no es válido.");
                }

                if (esCarpeta && id_elemento == id_carpeta_destino)
                {
                    throw new ArgumentException(
                        "No es posible mover una carpeta dentro de sí misma.");
                }

                // Seleccionar el procedimiento y parámetro correspondientes.
                string procedimiento = esCarpeta ? AccesoDatos.GCBibliotecaMoverCarpetas : AccesoDatos.GCBibliotecaMoverArchivos;

                string parametroId = esCarpeta ? "id_carpeta" : "id_archivo";

                var parametros = new Dictionary<string, string>
                {
                    { parametroId, id_elemento.ToString() },
                    { "id_carpeta_destino", id_carpeta_destino?.ToString() },
                    { "id_usuario", idUsuario.ToString() }
                };

                // Ejecutar el movimiento mediante ADO.NET.
                string resultado = AccesoDatos.ExecuteProcedure(procedimiento, parametros
                );

                if (string.IsNullOrWhiteSpace(resultado))
                {
                    throw new InvalidOperationException(
                        "SQL Server no devolvió información sobre el movimiento.");
                }

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                {
                    return Json(new
                    {
                        Status = "ERROR",
                        Message = resultado
                    });
                }

                // Validar el registro actualizado.
                var registros = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count != 1)
                {
                    throw new InvalidOperationException(
                        "SQL Server no devolvió un resultado válido.");
                }

                var elemento = registros[0];

                if (!elemento.TryGetValue(parametroId, out object identificador) || !long.TryParse(Convert.ToString(identificador), out long idResultado) || idResultado != id_elemento)
                {
                    throw new InvalidOperationException(
                        "El identificador devuelto no coincide con el solicitado.");
                }

                return Json(new
                {
                    Status = "OK",
                    Message = esCarpeta
                        ? "Carpeta movida correctamente."
                        : "Archivo movido correctamente.",
                    Data = elemento
                });
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

                return Json(new
                {
                    Status = "ERROR",
                    Message = HttpContext.IsDebuggingEnabled ||
                              ex is ArgumentException ||
                              ex is UnauthorizedAccessException
                        ? ex.Message
                        : "No fue posible mover el elemento.",
                    ExceptionMessage = HttpContext.IsDebuggingEnabled
                        ? ex.InnerException?.Message
                        : null
                });
            }
        }

        #endregion

        #region Metodos Playlists Multimedia

        /// <summary>
        /// Consulta las playlists registradas, aplicando filtros
        /// opcionales de búsqueda y estatus.
        /// </summary>
        /// <param name="busqueda">Nombre parcial de la playlist.</param>
        /// <param name="id_estatus">Identificador del estatus opcional.</param>
        /// <returns>Listado de playlists en formato JSON.</returns>
        [HttpGet]
        [Authorize]
        public JsonResult ListarPlaylists(string busqueda = null, int? id_estatus = null)
        {
            try
            {
                // Normalizar el texto de búsqueda.
                busqueda = string.IsNullOrWhiteSpace(busqueda) ? null : busqueda.Trim();

                if (busqueda != null && busqueda.Length > 200)
                    throw new ArgumentException(
                        "La búsqueda no puede exceder 200 caracteres.");

                // Validar el filtro de estatus.
                if (!ModelState.IsValidField("id_estatus") || (id_estatus.HasValue && id_estatus != 1 && id_estatus != 2))
                {
                    throw new ArgumentException(
                        "El estatus seleccionado no es válido.");
                }

                // Preparar los parámetros del procedimiento almacenado.
                var parametros = new Dictionary<string, string>
                {
                    { "busqueda", busqueda },
                    { "id_estatus", id_estatus?.ToString() }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaPlaylistListar,
                    parametros
                );

                // Validar la respuesta de SQL Server.
                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió información de las playlists.");

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                var playlists = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                return Json(new
                {
                    Status = "OK",
                    Data = playlists

                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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

        /// <summary>
        /// Consulta los modos de reproducción disponibles
        /// para la configuración de playlists.
        /// </summary>
        /// <returns>Catálogo de modos de reproducción en formato JSON.</returns>
        [HttpGet]
        [Authorize]
        public JsonResult ListarModosReproduccion()
        {
            try
            {
                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaPlaylistListarModosReproduccion,
                    null
                );

                // Validar la respuesta de SQL Server.
                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió los modos de reproducción.");

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                var modos = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                return Json(new
                {
                    Status = "OK",
                    Data = modos

                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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

        /// <summary>
        /// Consulta el catálogo de estatus administrativos
        /// disponibles para la administración de playlists.
        /// </summary>
        /// <returns>Catálogo de estatus en formato JSON.</returns>
        [HttpGet]
        [Authorize]
        public JsonResult ListarEstatusPlaylist()
        {
            try
            {
                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCConsultaEstatusAdministrativo,
                    null
                );

                // Validar la respuesta de SQL Server.
                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió el catálogo de estatus.");

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                var estatus = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                estatus.RemoveAll(item => Convert.ToInt32(item["id_estatus"]) != 1 && Convert.ToInt32(item["id_estatus"]) != 2);

                return Json(new
                {
                    Status = "OK",
                    Data = estatus

                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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

        /// <summary>
        /// Obtiene la información general de una playlist
        /// y sus elementos multimedia en el orden registrado.
        /// </summary>
        /// <param name="id_playlist">Identificador de la playlist.</param>
        /// <returns>Información y detalle de la playlist en formato JSON.</returns>
        [HttpGet]
        [Authorize]
        public JsonResult ObtenerDetallePlaylist(int id_playlist)
        {
            try
            {
                // Validar el identificador solicitado.
                if (!ModelState.IsValidField("id_playlist") || id_playlist <= 0)
                {
                    throw new ArgumentException(
                        "El identificador de la playlist no es válido.");
                }

                var parametros = new Dictionary<string, string>
                {
                    { "id_playlist", id_playlist.ToString() }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaPlaylistObtenerDetalle,
                    parametros
                );

                // Validar la respuesta de SQL Server.
                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió información de la playlist.");

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                var detalle = JsonConvert.DeserializeObject
                    <List<Dictionary<string, object>>>(resultado);

                if (detalle == null || detalle.Count == 0)
                    throw new InvalidOperationException(
                        "No se encontró la playlist solicitada.");

                return Json(new
                {
                    Status = "OK",
                    Data = detalle

                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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

        /// <summary>
        /// Crea o actualiza una playlist junto con sus elementos
        /// multimedia y su orden de reproducción.
        /// </summary>
        /// <param name="id_playlist">NULL para crear o identificador para editar.</param>
        /// <param name="nombre">Nombre de la playlist.</param>
        /// <param name="descripcion">Descripción opcional.</param>
        /// <param name="id_modo_reproduccion">Modo de reproducción.</param>
        /// <param name="archivos_json">Arreglo JSON de identificadores de archivos.</param>
        /// <param name="color_hex">Color de identificación de la playlist en formato #RRGGBB.</param>
        /// <returns>Resultado de la operación y playlist registrada.</returns>
        [HttpPost]
        [Authorize]
        public JsonResult GuardarPlaylist(int? id_playlist, string nombre, string descripcion, int id_modo_reproduccion, string archivos_json, string color_hex, string version_registro = null)
        {
            try
            {
                // Validar la sesión del usuario.
                if (!int.TryParse(Convert.ToString(Session["id_usuario"]), out int idUsuario) || idUsuario <= 0)
                {
                    throw new UnauthorizedAccessException(
                        "La sesión ha expirado o el usuario no es válido.");
                }

                // Validar el identificador de la playlist.
                if (!ModelState.IsValidField("id_playlist") || (id_playlist.HasValue && id_playlist.Value <= 0))
                {
                    throw new ArgumentException(
                        "El identificador de la playlist no es válido.");
                }

                // Validar y normalizar el nombre.
                nombre = nombre?.Trim();

                if (string.IsNullOrWhiteSpace(nombre))
                    throw new ArgumentException(
                        "El nombre de la playlist es obligatorio.");

                if (nombre.Length > 200)
                    throw new ArgumentException(
                        "El nombre no puede exceder 200 caracteres.");

                // Normalizar la descripción.
                descripcion = string.IsNullOrWhiteSpace(descripcion) ? null : descripcion.Trim();

                if (descripcion != null && descripcion.Length > 500)
                    throw new ArgumentException(
                        "La descripción no puede exceder 500 caracteres.");

                // Validar el color de identificación de la playlist.
                if (string.IsNullOrEmpty(color_hex) ||
                    !System.Text.RegularExpressions.Regex.IsMatch(
                        color_hex, @"\A#[0-9a-fA-F]{6}\z"))
                {
                    throw new ArgumentException(
                        "El color de identificación debe tener un formato hexadecimal válido (#RRGGBB).");
                }

                // Normalizar el color a mayúsculas.
                color_hex = color_hex.ToUpperInvariant();

                // Validar el modo de reproducción.
                if (!ModelState.IsValidField("id_modo_reproduccion") ||
                    id_modo_reproduccion <= 0)
                {
                    throw new ArgumentException(
                        "El modo de reproducción no es válido.");
                }

                // Validar que se recibió el arreglo de archivos.
                // Una playlist vacía debe enviarse como [].
                if (string.IsNullOrWhiteSpace(archivos_json))
                {
                    throw new ArgumentException(
                        "No se recibió la información de los archivos.");
                }

                // Validar la versión del registro cuando se trata de una edición.
                if (id_playlist.HasValue &&
                    (string.IsNullOrEmpty(version_registro) ||
                     !System.Text.RegularExpressions.Regex.IsMatch(
                         version_registro, @"\A0x[0-9a-fA-F]{16}\z")))
                {
                    throw new ArgumentException(
                        "La versión de la playlist no es válida. Actualiza la información.");
                }

                // Preparar los parámetros del procedimiento almacenado.
                var parametros = new Dictionary<string, string>
                {
                    { "id_playlist", id_playlist?.ToString() },
                    { "nombre", nombre },
                    { "descripcion", descripcion },
                    { "id_modo_reproduccion", id_modo_reproduccion.ToString() },
                    { "archivos_json", archivos_json },
                    { "id_usuario", idUsuario.ToString() },
                    { "version_registro", version_registro },
                    { "color_hex", color_hex }
                };

                // Registrar o actualizar la playlist.
                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaPlaylistGuardar,
                    parametros
                );

                // Validar la respuesta de SQL Server.
                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió información de la playlist.");

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                var registros = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count != 1)
                    throw new InvalidOperationException(
                        "SQL Server no devolvió un resultado válido.");

                var playlist = registros[0];

                // Confirmar el identificador de la playlist registrada.
                if (!playlist.ContainsKey("id_playlist") || !int.TryParse(Convert.ToString(playlist["id_playlist"]), out int idPlaylistResultado) || idPlaylistResultado <= 0)
                {
                    throw new InvalidOperationException(
                        "SQL Server no devolvió un identificador de playlist válido.");
                }

                if (id_playlist.HasValue && idPlaylistResultado != id_playlist.Value)
                {
                    throw new InvalidOperationException(
                        "El identificador devuelto no coincide con el solicitado.");
                }

                return Json(new
                {
                    Status = "OK",
                    Message = id_playlist.HasValue
                        ? "Playlist actualizada correctamente."
                        : "Playlist creada correctamente.",
                    Data = playlist
                });
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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
        /// Activa o desactiva una playlist registrada.
        /// Las reglas de negocio se validan en SQL Server.
        /// </summary>
        /// <param name="id_playlist">Identificador de la playlist.</param>
        /// <param name="id_estatus">1: Activo, 2: Inactivo.</param>
        /// <returns>Resultado del cambio de estatus.</returns>
        [HttpPost]
        [Authorize]
        public JsonResult CambiarEstatusPlaylist(int id_playlist, int id_estatus, string version_registro)
        {
            try
            {
                // Validar la sesión del usuario.
                if (!int.TryParse(Convert.ToString(Session["id_usuario"]), out int idUsuario) || idUsuario <= 0)
                {
                    throw new UnauthorizedAccessException(
                        "La sesión ha expirado o el usuario no es válido.");
                }

                // Validar el identificador de la playlist.
                if (!ModelState.IsValidField("id_playlist") || id_playlist <= 0)
                {
                    throw new ArgumentException(
                        "El identificador de la playlist no es válido.");
                }

                // Validar el estatus solicitado.
                if (!ModelState.IsValidField("id_estatus") ||
                    (id_estatus != 1 && id_estatus != 2))
                {
                    throw new ArgumentException(
                        "El estatus seleccionado no es válido.");
                }

                // Validar la versión del registro.
                if (string.IsNullOrEmpty(version_registro) ||
                    !System.Text.RegularExpressions.Regex.IsMatch(
                        version_registro, @"\A0x[0-9a-fA-F]{16}\z"))
                {
                    throw new ArgumentException(
                        "La versión de la playlist no es válida. Actualiza la información.");
                }

                // Preparar los parámetros del procedimiento almacenado.
                var parametros = new Dictionary<string, string>
                {
                    { "id_playlist", id_playlist.ToString() },
                    { "id_estatus", id_estatus.ToString() },
                    { "id_usuario", idUsuario.ToString() },
                    { "version_registro", version_registro }
                };

                // Ejecutar el cambio de estatus.
                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCBibliotecaPlaylistCambiarEstatus,
                    parametros
                );

                // Validar la respuesta de SQL Server.
                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió información del cambio de estatus.");

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                var registros = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count != 1)
                    throw new InvalidOperationException(
                        "SQL Server no devolvió un resultado válido.");

                var playlist = registros[0];

                // Confirmar que el resultado corresponde a la playlist.
                if (!playlist.ContainsKey("id_playlist") || !int.TryParse(Convert.ToString(playlist["id_playlist"]), out int idPlaylistResultado) || idPlaylistResultado != id_playlist)
                {
                    throw new InvalidOperationException(
                        "El identificador devuelto no coincide con el solicitado.");
                }

                // Confirmar que se aplicó el estatus solicitado.
                if (!playlist.ContainsKey("id_estatus") || !int.TryParse(Convert.ToString(playlist["id_estatus"]), out int idEstatusResultado) || idEstatusResultado != id_estatus)
                {
                    throw new InvalidOperationException(
                        "El estatus devuelto no coincide con el solicitado.");
                }

                return Json(new
                {
                    Status = "OK",
                    Message = id_estatus == 1
                        ? "Playlist activada correctamente."
                        : "Playlist desactivada correctamente.",
                    Data = playlist
                });
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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

        #endregion

        #region Metodos de Programación de contenidos Multimedia

        /// <summary>
        /// Obtiene la configuración de un calendario específico
        /// o del Calendario General cuando no se proporciona un identificador.
        /// Permite identificar una instalación sin configuración inicial.
        /// </summary>
        /// <param name="id_calendario">
        /// Identificador opcional del calendario.
        /// </param>
        /// <returns>
        /// Configuración del calendario y estado de configuración inicial.
        /// </returns>
        [HttpGet]
        [Authorize]
        public JsonResult ObtenerConfiguracionCalendario(int? id_calendario = null)
        {
            try
            {
                // Validar el identificador cuando se proporciona.
                if (!ModelState.IsValid ||
                    (id_calendario.HasValue && id_calendario.Value <= 0))
                {
                    throw new ArgumentException(
                        "El identificador del calendario no es válido.");
                }

                // Preparar los parámetros del procedimiento almacenado.
                var parametros = new Dictionary<string, string>
                {
                    { "id_calendario", id_calendario?.ToString() }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCCalendarioObtenerConfiguracion,
                    parametros
                );

                // Validar la respuesta de SQL Server.
                if (string.IsNullOrWhiteSpace(resultado))
                {
                    throw new InvalidOperationException(
                        "SQL Server no devolvió la configuración del calendario.");
                }

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidOperationException(resultado);
                }

                var registros = JsonConvert.DeserializeObject
                    <List<Dictionary<string, object>>>(resultado);

                // Validar la integridad del resultado.
                if (registros == null || registros.Count > 1)
                {
                    throw new InvalidOperationException(
                        "No se obtuvo una configuración válida del calendario.");
                }

                // Identificar una instalación sin calendario configurado.
                if (registros.Count == 0)
                {
                    if (id_calendario.HasValue)
                    {
                        throw new InvalidOperationException(
                            "El calendario solicitado no existe.");
                    }

                    return Json(new
                    {
                        Status = "OK",
                        Configurado = false,
                        Data = (object)null

                    }, JsonRequestBehavior.AllowGet);
                }

                // Devolver la configuración existente.
                return Json(new
                {
                    Status = "OK",
                    Configurado = true,
                    Data = registros[0]

                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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

        /// <summary>
        /// Registra o actualiza la configuración general del calendario.
        /// SQL Server valida el horario operativo, la playlist predeterminada
        /// y los posibles conflictos con programaciones existentes.
        /// </summary>
        /// <param name="id_calendario">Identificador del calendario o NULL para creación.</param>
        /// <param name="hora_apertura">Hora de inicio de operaciones.</param>
        /// <param name="hora_cierre">Hora de finalización de operaciones.</param>
        /// <param name="id_playlist_predeterminada">Playlist predeterminada.</param>
        /// <param name="version_registro">Versión del registro para concurrencia.</param>
        /// <returns>Resultado de la configuración guardada.</returns>
        [HttpPost]
        [Authorize]
        public JsonResult GuardarConfiguracionCalendario(int? id_calendario, string hora_apertura, string hora_cierre, int id_playlist_predeterminada, string version_registro = null)
        {
            try
            {
                // Validar la sesión del usuario.
                if (!int.TryParse(Convert.ToString(Session["id_usuario"]),
                    out int idUsuario) || idUsuario <= 0)
                {
                    throw new UnauthorizedAccessException(
                        "La sesión del usuario no es válida.");
                }

                // Validar los identificadores recibidos.
                if (!ModelState.IsValid || (id_calendario.HasValue && id_calendario.Value <= 0) || id_playlist_predeterminada <= 0)
                {
                    throw new ArgumentException(
                        "El calendario o la playlist predeterminada no son válidos.");
                }

                // Validar el formato de las horas.
                string[] formatosHora = { @"hh\:mm", @"hh\:mm\:ss" };

                if (!TimeSpan.TryParseExact(hora_apertura, formatosHora, CultureInfo.InvariantCulture, out TimeSpan apertura) || !TimeSpan.TryParseExact(hora_cierre, formatosHora, CultureInfo.InvariantCulture, out TimeSpan cierre))
                {
                    throw new ArgumentException(
                        "El horario operativo no tiene un formato válido.");
                }

                if (apertura == cierre)
                    throw new ArgumentException(
                        "La hora de apertura y cierre no pueden ser iguales.");

                // Validar la versión para actualizaciones.
                if (id_calendario.HasValue && (string.IsNullOrWhiteSpace(version_registro) || version_registro.Length != 18))
                {
                    throw new ArgumentException(
                        "La versión del calendario no es válida.");
                }

                var parametros = new Dictionary<string, string>
                {
                    { "id_calendario", id_calendario?.ToString() },
                    { "hora_apertura", apertura.ToString(@"hh\:mm\:ss") },
                    { "hora_cierre", cierre.ToString(@"hh\:mm\:ss") },
                    { "id_playlist_predeterminada", id_playlist_predeterminada.ToString() },
                    { "id_usuario", idUsuario.ToString() },
                    { "version_registro", version_registro }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCCalendarioGuardarConfiguracion,
                    parametros
                );

                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió información del calendario guardado.");

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                var registros = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count != 1)
                    throw new InvalidOperationException(
                        "SQL Server no devolvió un resultado válido.");

                return Json(new
                {
                    Status = "OK",
                    Message = "Configuración del calendario guardada correctamente.",
                    Data = registros[0]
                });
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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
        /// Consulta las programaciones de contenido correspondientes
        /// al período visible del calendario.
        /// </summary>
        /// <param name="id_calendario">Identificador del calendario.</param>
        /// <param name="fecha_inicio">Fecha inicial inclusiva.</param>
        /// <param name="fecha_fin">Fecha final exclusiva.</param>
        /// <returns>Listado de programaciones registradas.</returns>
        [HttpGet]
        [Authorize]
        public JsonResult ListarProgramaciones(int id_calendario, string fecha_inicio, string fecha_fin)
        {
            try
            {
                if (!ModelState.IsValid || id_calendario <= 0)
                    throw new ArgumentException(
                        "El identificador del calendario no es válido.");

                // Validar las fechas del período solicitado.
                if (!DateTime.TryParseExact(fecha_inicio, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime inicio) || !DateTime.TryParseExact(fecha_fin, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime fin))
                {
                    throw new ArgumentException(
                        "Las fechas del período no son válidas.");
                }

                if (fin <= inicio)
                    throw new ArgumentException(
                        "La fecha final debe ser mayor a la fecha inicial.");

                var parametros = new Dictionary<string, string>
                {
                    { "id_calendario", id_calendario.ToString() },
                    { "fecha_inicio", inicio.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) },
                    { "fecha_fin", fin.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCCalendarioListarProgramaciones,
                    parametros
                );

                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió información de las programaciones.");

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                var programaciones = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (programaciones == null)
                    throw new InvalidOperationException(
                        "El listado de programaciones no es válido.");

                return Json(new
                {
                    Status = "OK",
                    Data = programaciones

                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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

        /// <summary>
        /// Obtiene los indicadores del calendario para el período solicitado:
        /// horario operativo, total de programaciones y playlist predeterminada.
        /// </summary>
        /// <param name="id_calendario">Identificador del calendario.</param>
        /// <param name="fecha_inicio">Fecha inicial inclusiva.</param>
        /// <param name="fecha_fin">Fecha final exclusiva.</param>
        /// <returns>Indicadores del calendario en formato JSON.</returns>
        [HttpGet]
        [Authorize]
        public JsonResult ObtenerCifrasKPICalendario(int id_calendario, string fecha_inicio, string fecha_fin)
        {
            try
            {
                if (!ModelState.IsValid || id_calendario <= 0)
                    throw new ArgumentException(
                        "El identificador del calendario no es válido.");

                if (!DateTime.TryParseExact(fecha_inicio, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime inicio) || !DateTime.TryParseExact(fecha_fin, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime fin))
                {
                    throw new ArgumentException(
                        "Las fechas del período no son válidas.");
                }

                if (fin <= inicio)
                    throw new ArgumentException(
                        "La fecha final debe ser mayor a la fecha inicial.");

                var parametros = new Dictionary<string, string>
                {
                    { "id_calendario", id_calendario.ToString() },
                    { "fecha_inicio", inicio.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) },
                    { "fecha_fin", fin.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCConsultaCifrasKPICalendario,
                    parametros
                );

                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió los indicadores del calendario.");

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                var resumen = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (resumen == null || resumen.Count != 1)
                    throw new InvalidOperationException(
                        "SQL Server no devolvió indicadores válidos.");

                return Json(new
                {
                    Status = "OK",
                    Data = resumen[0]

                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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

        /// <summary>
        /// Crea o actualiza una programación de contenido.
        /// SQL Server valida la disponibilidad de la playlist,
        /// el horario operativo, la superposición de horarios y la concurrencia.
        /// </summary>
        /// <param name="id_programacion">Identificador o NULL para una nueva programación.</param>
        /// <param name="id_calendario">Identificador del calendario.</param>
        /// <param name="id_playlist">Playlist asignada.</param>
        /// <param name="fecha_inicio">Fecha y hora de inicio.</param>
        /// <param name="fecha_fin">Fecha y hora de finalización.</param>
        /// <param name="version_registro">Versión del registro para concurrencia.</param>
        /// <returns>Identificador y versión de la programación guardada.</returns>
        [HttpPost]
        [Authorize]
        public JsonResult GuardarProgramacion(long? id_programacion, int id_calendario, int id_playlist, string fecha_inicio, string fecha_fin, string version_registro = null)
        {
            try
            {
                if (!int.TryParse(Convert.ToString(Session["id_usuario"]),
                    out int idUsuario) || idUsuario <= 0)
                {
                    throw new UnauthorizedAccessException(
                        "La sesión del usuario no es válida.");
                }

                if (!ModelState.IsValid ||
                    id_calendario <= 0 ||
                    id_playlist <= 0 ||
                    (id_programacion.HasValue && id_programacion.Value <= 0))
                {
                    throw new ArgumentException(
                        "Los identificadores de la programación no son válidos.");
                }

                // Validar las fechas y horas recibidas.
                string[] formatosFecha = { "yyyy-MM-ddTHH:mm", "yyyy-MM-ddTHH:mm:ss" };

                if (!DateTime.TryParseExact(fecha_inicio, formatosFecha, CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime inicio) || !DateTime.TryParseExact(fecha_fin, formatosFecha, CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime fin))
                {
                    throw new ArgumentException(
                        "Las fechas y horas de la programación no son válidas.");
                }

                if (fin <= inicio)
                    throw new ArgumentException(
                        "La fecha y hora final deben ser mayores a las iniciales.");

                if (id_programacion.HasValue &&
                    (string.IsNullOrWhiteSpace(version_registro) ||
                     version_registro.Length != 18))
                {
                    throw new ArgumentException(
                        "La versión de la programación no es válida.");
                }

                var parametros = new Dictionary<string, string>
                {
                    { "id_programacion", id_programacion?.ToString() },
                    { "id_calendario", id_calendario.ToString() },
                    { "id_playlist", id_playlist.ToString() },
                    { "fecha_inicio", inicio.ToString("yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture) },
                    { "fecha_fin", fin.ToString("yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture) },
                    { "id_usuario", idUsuario.ToString() },
                    { "version_registro", version_registro }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCCalendarioGuardarProgramacion,
                    parametros
                );

                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió información de la programación guardada.");

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                var registros = JsonConvert.DeserializeObject
                    <List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count != 1)
                    throw new InvalidOperationException(
                        "SQL Server no devolvió un resultado válido.");

                return Json(new
                {
                    Status = "OK",
                    Message = id_programacion.HasValue
                        ? "Programación actualizada correctamente."
                        : "Programación creada correctamente.",
                    Data = registros[0]
                });
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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
        /// Elimina una programación vigente o futura del calendario.
        /// SQL Server protege las programaciones finalizadas y valida
        /// la versión del registro antes de realizar la eliminación.
        /// </summary>
        /// <param name="id_programacion">Programación que se eliminará.</param>
        /// <param name="id_calendario">Identificador del calendario.</param>
        /// <param name="version_registro">Versión del registro para concurrencia.</param>
        /// <returns>Resultado de la eliminación.</returns>
        [HttpPost]
        [Authorize]
        public JsonResult EliminarProgramacion(long id_programacion, int id_calendario, string version_registro)
        {
            try
            {
                if (!int.TryParse(Convert.ToString(Session["id_usuario"]),
                    out int idUsuario) || idUsuario <= 0)
                {
                    throw new UnauthorizedAccessException(
                        "La sesión del usuario no es válida.");
                }

                if (!ModelState.IsValid ||
                    id_programacion <= 0 ||
                    id_calendario <= 0)
                {
                    throw new ArgumentException(
                        "La programación o el calendario no son válidos.");
                }

                if (string.IsNullOrWhiteSpace(version_registro) ||
                    version_registro.Length != 18)
                {
                    throw new ArgumentException(
                        "La versión de la programación no es válida.");
                }

                var parametros = new Dictionary<string, string>
                {
                    { "id_programacion", id_programacion.ToString() },
                    { "id_calendario", id_calendario.ToString() },
                    { "id_usuario", idUsuario.ToString() },
                    { "version_registro", version_registro }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCCalendarioEliminarProgramacion,
                    parametros
                );

                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió el resultado de la eliminación.");

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                var registros = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count != 1)
                    throw new InvalidOperationException(
                        "SQL Server no devolvió un resultado válido.");

                return Json(new
                {
                    Status = "OK",
                    Message = "Programación eliminada correctamente.",
                    Data = registros[0]
                });
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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
        /// Valida las fechas destino de una replicación, identifica conflictos
        /// y obtiene la huella necesaria para confirmar posteriormente la operación.
        /// No modifica las programaciones existentes.
        /// </summary>
        /// <param name="id_calendario">Identificador del calendario.</param>
        /// <param name="fecha_origen">Fecha de las programaciones que se copiarán.</param>
        /// <param name="fecha_inicio">Fecha inicial del destino, inclusiva.</param>
        /// <param name="fecha_fin">Fecha final del destino, inclusiva.</param>
        /// <param name="dias_semana">Máscara de siete posiciones, de lunes a domingo.</param>
        /// <returns>Resultado de validación por fecha y huella de replicación.</returns>
        [HttpPost]
        [Authorize]
        public JsonResult ValidarReplicacion(int id_calendario, string fecha_origen, string fecha_inicio, string fecha_fin, string dias_semana)
        {
            try
            {
                if (!int.TryParse(Convert.ToString(Session["id_usuario"]),
                    out int idUsuario) || idUsuario <= 0)
                {
                    throw new UnauthorizedAccessException(
                        "La sesión del usuario no es válida.");
                }

                if (!ModelState.IsValid || id_calendario <= 0)
                    throw new ArgumentException(
                        "El identificador del calendario no es válido.");

                // Validar las fechas de origen y destino.
                if (!DateTime.TryParseExact(fecha_origen, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime origen) || !DateTime.TryParseExact(fecha_inicio, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime inicio) || !DateTime.TryParseExact(fecha_fin, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime fin))
                {
                    throw new ArgumentException(
                        "Las fechas de replicación no son válidas.");
                }

                if (fin < inicio)
                    throw new ArgumentException(
                        "La fecha final no puede ser menor a la fecha inicial.");

                // Validar la selección de días de la semana.
                if (string.IsNullOrWhiteSpace(dias_semana) ||
                    dias_semana.Length != 7 ||
                    dias_semana.Trim('0', '1').Length != 0 ||
                    !dias_semana.Contains("1"))
                {
                    throw new ArgumentException(
                        "Debes seleccionar al menos un día de la semana válido.");
                }

                var parametros = new Dictionary<string, string>
                {
                    { "id_calendario", id_calendario.ToString() },
                    { "fecha_origen", origen.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) },
                    { "fecha_inicio", inicio.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) },
                    { "fecha_fin", fin.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) },
                    { "dias_semana", dias_semana },
                    { "id_usuario", idUsuario.ToString() }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCCalendarioValidarReplicacion,
                    parametros
                );

                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió la validación de replicación.");

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                var registros = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count == 0)
                    throw new InvalidOperationException(
                        "No se obtuvieron fechas destino para replicar.");

                return Json(new
                {
                    Status = "OK",
                    Data = registros
                });
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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
        /// Ejecuta la replicación de programaciones previamente validada,
        /// conservando o reemplazando las programaciones existentes.
        /// SQL Server verifica nuevamente la huella y las reglas de negocio
        /// antes de realizar los cambios mediante una transacción.
        /// </summary>
        /// <param name="id_calendario">Identificador del calendario.</param>
        /// <param name="fecha_origen">Fecha de las programaciones de origen.</param>
        /// <param name="fecha_inicio">Fecha inicial del destino, inclusiva.</param>
        /// <param name="fecha_fin">Fecha final del destino, inclusiva.</param>
        /// <param name="dias_semana">Máscara de días de lunes a domingo.</param>
        /// <param name="reemplazar_existentes">Indica si se reemplazarán las programaciones existentes.</param>
        /// <param name="huella_replicacion">Huella obtenida durante la validación previa.</param>
        /// <returns>Resumen de la replicación ejecutada.</returns>
        [HttpPost]
        [Authorize]
        public JsonResult ReplicarProgramacion(int id_calendario, string fecha_origen, string fecha_inicio, string fecha_fin, string dias_semana, bool? reemplazar_existentes, string huella_replicacion)
        {
            try
            {
                if (!int.TryParse(Convert.ToString(Session["id_usuario"]),
                    out int idUsuario) || idUsuario <= 0)
                {
                    throw new UnauthorizedAccessException(
                        "La sesión del usuario no es válida.");
                }

                if (!ModelState.IsValid || id_calendario <= 0)
                    throw new ArgumentException(
                        "Los parámetros de replicación no son válidos.");

                if (!reemplazar_existentes.HasValue)
                    throw new ArgumentException(
                        "Debes indicar si deseas conservar o reemplazar las programaciones existentes.");

                // Validar las fechas de origen y destino.
                if (!DateTime.TryParseExact(fecha_origen, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime origen) || !DateTime.TryParseExact(fecha_inicio, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime inicio) || !DateTime.TryParseExact(fecha_fin, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime fin))
                {
                    throw new ArgumentException(
                        "Las fechas de replicación no son válidas.");
                }

                if (fin < inicio)
                    throw new ArgumentException(
                        "La fecha final no puede ser menor a la fecha inicial.");

                if (string.IsNullOrWhiteSpace(dias_semana) || dias_semana.Length != 7 || dias_semana.Trim('0', '1').Length != 0 || !dias_semana.Contains("1"))
                {
                    throw new ArgumentException(
                        "Debes seleccionar al menos un día de la semana válido.");
                }

                // Validar la huella SHA-256 de la confirmación.
                if (string.IsNullOrWhiteSpace(huella_replicacion) || huella_replicacion.Length != 64 || !System.Text.RegularExpressions.Regex.IsMatch(huella_replicacion, @"\A[0-9A-Fa-f]{64}\z"))
                {
                    throw new ArgumentException(
                        "La confirmación no es válida. Valida nuevamente.");
                }

                var parametros = new Dictionary<string, string>
                {
                    { "id_calendario", id_calendario.ToString() },
                    { "fecha_origen", origen.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) },
                    { "fecha_inicio", inicio.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) },
                    { "fecha_fin", fin.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) },
                    { "dias_semana", dias_semana },
                    { "id_usuario", idUsuario.ToString() },
                    { "reemplazar_existentes", reemplazar_existentes.Value ? "1" : "0" },
                    { "huella_replicacion", huella_replicacion }
                };

                string resultado = AccesoDatos.ExecuteProcedure(
                    AccesoDatos.GCCalendarioReplicarProgramacion,
                    parametros
                );

                if (string.IsNullOrWhiteSpace(resultado))
                    throw new InvalidOperationException(
                        "SQL Server no devolvió el resultado de la replicación.");

                if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException(resultado);

                var registros = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resultado);

                if (registros == null || registros.Count != 1)
                    throw new InvalidOperationException(
                        "SQL Server no devolvió un resumen válido de la replicación.");

                var resumen = registros[0];

                if (!resumen.TryGetValue("total_fechas_replicadas", out object total) || !int.TryParse(Convert.ToString(total), out int fechasReplicadas) || fechasReplicadas < 0)
                {
                    throw new InvalidOperationException(
                        "El resultado de la replicación no es válido.");
                }

                return Json(new
                {
                    Status = "OK",
                    Message = fechasReplicadas > 0
                        ? "Replicación realizada correctamente."
                        : "No se replicaron programaciones. Consulta el resultado de la operación.",
                    Data = resumen
                });
            }
            catch (Exception ex)
            {
                Trace.TraceError(ex.ToString());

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


        #endregion

    }
}