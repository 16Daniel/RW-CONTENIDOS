using DigitalSignagePWeb.Models;
using Newtonsoft.Json;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Web;
using System.Web.Mvc;

namespace DigitalSignagePWeb.Controllers
{
    [Authorize]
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

        #endregion
    }
}