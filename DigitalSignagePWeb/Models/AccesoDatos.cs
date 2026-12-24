using Newtonsoft.Json;
using System;
using System.Collections.Generic;
using System.Configuration;
using System.Data;
using System.Data.SqlClient;
using System.IO;
using System.Security.Cryptography;
using System.Text;

namespace DigitalSignagePWeb.Models
{
    public class AccesoDatos
    {

        #region Login
        //SP para validar usuarios
        public string GCValidaUsuarios { get { return "EXEC SpOpMxDS_ValidaUsuario @email, @password"; } }

        #endregion

        #region Usuarios
        //SP para consultar areas
        public string GCConsultaAreas { get { return "EXEC SpOpMxDS_ConsultaAreas"; } }

        //SP para consultar sucursales
        public string GCConsultaSucursales { get { return "EXEC SpOpMxDS_ConsultaSucursales"; } }

        //SP para consultar roles
        public string GCConsultaRoles { get { return "EXEC SpOpMxDS_ConsultaRoles"; } }

        // SP para actualizar la información del usuario
        public string GCActualizaInfoUsuario { get { return "EXEC SpOpMxDS_ActualizarInformacionUsuario @id_usuario, @nombre, @apellido_paterno, @apellido_materno, @id_area, @id_sucursal, @id_rol"; } }

        #endregion

        #region Monitoreo
        //SP para consultar regiones
        public string GCConsultaRegiones { get { return "EXEC SpOpMxDS_ConsultaRegiones"; } }

        //SP para consultar estatus players
        public string GCConsultaEstatusPlayer { get { return "EXEC SpOpMxDS_ConsultaEstatusPlayer"; } }

        //SP para consultar players
        public string GCConsultaPlayers { get { return "EXEC SpOpMxDS_ConsultaPlayers"; } }

        #endregion

        #region Administrar dispositivos
        //SP para consultar las cifras de los KPI's
        public string GCConsultaCifrasKPIPlayersAdmin { get { return "SpOpMxDS_ConsultaCifrasKPIPlayersAdmin"; } }

        //SP para consultar players administracion
        public string GCConsultaPlayersAdministracion { get { return "EXEC SpOpMxDS_ConsultaPlayersAdministracion @busqueda, @id_estado, @id_estatus_admin"; } }

        //SP para consultar estatus administrativos
        public string GCConsultaEstatusAdministrativo { get { return "EXEC SpOpMxDS_ConsultaEstatusAdministrativo"; } }
        
        //SP para consultar player por id
        public string GCConsultaConsultaInformacionPlayerAdmin { get { return "EXEC SpOpMxDS_ConsultaInformacionPlayerAdmin @id_player"; } }

        //SP para consultar unidad almacenamiento 
        public string GCConsultaConsultaUnidadAlmacenamiento { get { return "EXEC SpOpMxDS_ConsultaUnidadAlmacenamiento"; } }

        //SP para registrar un nuevo player
        public string GCInsertaNuevoPlayer { get { return "EXEC SpOpMxDS_InsertarNuevoPlayer @id_sucursal, @numero_serie, @capacidad_almacenamiento, @id_unidad_almacenamiento, @id_estatus_admin"; } }

        //SP modificar la informacion administrativa de un player
        public string GCActualizarInformacionPlayerAdmin { get { return "EXEC SpOpMxDS_ActualizarInformacionPlayerAdmin @id_player, @id_sucursal, @capacidad_almacenamiento, @id_unidad_almacenamiento"; } }

        //SP para cambiar el estatus adminstrativo de un player
        public string GCModificarEstatusPlayer { get { return "EXEC SpOpMxDS_ModificarEstatusPlayer @id_player, @id_estatus_admin"; } }

        //SP Consulta la información de vinculación y seguridad de un Player
        public string GCConsultarVinculacionPlayerAdmin { get { return "EXEC SpOpMxDS_ConsultarVinculacionPlayerAdmin @numero_serie"; } }

        //SP Autoriza o rechaza una solicitud de vinculación de un Player
        public string GCResolverSolicitudVinculacionPlayer { get { return "EXEC SpOpMxDS_ResolverSolicitudVinculacionPlayer @id_solicitud_vinculacion, @id_usuario_resolucion, @autorizar, @observaciones"; } }


        #endregion

        #region Configurar dispositivos

        //SP para consultar players administracion
        public string GCConsultaPlayersConfigDisp { get { return "EXEC SpOpMxDS_ConsultaPlayersConfigurarDisp @busqueda, @id_estado, @id_estatus_admin"; } }

        //SP para consultar la configuracion de un player (individual)
        public string GCConsultaConfiguracionPlayer { get { return "EXEC SpOpMxDS_ConsultaConfiguracionPlayer @id_player"; } }

        //SP para guardar configuracion de players (individual)
        public string GCGuardarConfiguracionPlayer { get { return "EXEC SpOpMxDS_GuardarConfiguracionPlayer @id_player, @id_audio"; } }

        //SP para guardar configuracion de players (Masiva)
        public string GCGuardarConfiguracionMasivaPlayer { get { return "EXEC SpOpMxDS_GuardarConfiguracionMasivaPlayer @id_audio"; } }
        
        // SP para confirmar la versión de configuración aplicada por el Player.        
        public string GCConfirmarConfiguracionPlayer { get { return "EXEC SpOpMxDS_ConfirmarConfiguracionPlayer @id_player, @version_aplicada"; } }

        #endregion

        #region Biblioteca Multimedia

        // SP para obtener carpetas y archivos de una ubicación del explorador multimedia.
        public string GCBibliotecaListarContenido { get { return "EXEC SpOpMxDS_Biblioteca_ListarContenido @id_carpeta"; } }

        // SP para la ruta lógica completa de una carpeta y los niveles necesarios para construir su navegación en la plataforma
        public string GCBibliotecaObtenerRutaCarpeta { get { return "EXEC SpOpMxDS_Biblioteca_ObtenerRutaCarpeta @id_carpeta"; } }

        // SP para crear carpetas y subcarpetas en la Biblioteca Multimedia.
        public string GCBibliotecaCrearCarpetas { get { return "EXEC SpOpMxDS_Biblioteca_CrearCarpetas @nombre, @id_carpeta_padre, @id_usuario"; } }

        // SP para renombrar carpetas y subcarpetas conservando su ubicación y relaciones.
        public string GCBibliotecaRenombrarCarpetas { get { return "EXEC SpOpMxDS_Biblioteca_RenombrarCarpetas @id_carpeta, @nombre, @id_usuario"; } }
        
        // SP para renombrar archivos conservando su ubicación y relaciones.
        public string GCBibliotecaRenombrarArchivos { get { return "EXEC SpOpMxDS_Biblioteca_RenombrarArchivos @id_archivo, @nuevo_nombre, @id_usuario"; } }

        // Obtiene las configuraciones técnicas multimedia habilitadas y vigentes.
        public string GCBibliotecaObtenerConfiguracionesMultimedia { get { return "EXEC SpOpMxDS_Biblioteca_ObtenerConfiguracionesMultimedia @id_tipo_archivo"; } }

        // Obtiene el formato de archivo multimedia habilitado y vigente para una extensión específica.
        public string GCBibliotecaObtenerFormatoArchivo { get { return "EXEC SpOpMxDS_Biblioteca_ObtenerFormatoArchivo @extension"; } }
        
        // Registra un archivo multimedia previamente validado y publicado en el almacenamiento físico.
        public string GCBibliotecaRegistrarArchivos { get { return "EXEC SpOpMxDS_Biblioteca_RegistrarArchivos @id_carpeta, @nombre, @nombre_fisico, @ruta_relativa, @id_formato_archivo, @tamanio_bytes, @hash_sha256, @duracion_segundos, @ancho, @alto, @codec_video, @codec_audio, @id_usuario, @perfil_video, @nivel_video, @fps, @bitrate_video_kbps, @bitrate_pico_video_kbps, @profundidad_color, @formato_pixel, @faststart, @perfil_audio, @bitrate_audio_kbps, @frecuencia_audio_hz, @canales_audio, @modo_bitrate_audio, @sonoridad_lufs, @pico_verdadero_dbtp, @audio_normalizado, @version_estandar"; } }
        
        // Obtiene el detalle de un archivo multimedia específico.
        public string GCBibliotecaObtenerDetalleArchivo { get { return "EXEC SpOpMxDS_Biblioteca_ObtenerDetalleArchivo @id_archivo"; } }
        
        // Obtiene el detalle de un archivo multimedia específico.
        public string GCBibliotecaMoverCarpetas { get { return "EXEC SpOpMxDS_Biblioteca_MoverCarpetas @id_carpeta, @id_carpeta_destino, @id_usuario"; } }
        
        // Obtiene el detalle de un archivo multimedia específico.
        public string GCBibliotecaMoverArchivos { get { return "EXEC SpOpMxDS_Biblioteca_MoverArchivos @id_archivo, @id_carpeta_destino, @id_usuario"; } }

        // Obtiene la informacion por filtros aplicados para la busqueda de contenido
        public string GCBibliotecaBuscarContenido { get { return "EXEC SpOpMxDS_Biblioteca_BuscarContenido @busqueda, @id_tipo_elemento, @id_tipo_archivo, @id_formato_archivo, @max_resultados"; } }

        #endregion

        #region Playlists

        // SP para consultar playlists aplicando filtros de búsqueda y estatus.
        public string GCBibliotecaPlaylistListar { get { return "EXEC SpOpMxDS_Biblioteca_Playlist_Listar @busqueda, @id_estatus"; } }

        // SP para consultar los modos de reproducción disponibles.
        public string GCBibliotecaPlaylistListarModosReproduccion { get { return "EXEC SpOpMxDS_Biblioteca_Playlist_ListarModosReproduccion"; } }

        // SP para consultar la información y los videos de una playlist.
        public string GCBibliotecaPlaylistObtenerDetalle { get { return "EXEC SpOpMxDS_Biblioteca_Playlist_ObtenerDetalle @id_playlist"; } }

        // SP para crear o actualizar una playlist y sus elementos multimedia.
        public string GCBibliotecaPlaylistGuardar { get { return "EXEC SpOpMxDS_Biblioteca_Playlist_Guardar @id_playlist, @nombre, @descripcion, @id_modo_reproduccion, @archivos_json, @id_usuario, @version_registro, @color_hex"; } }

        // SP para activar o desactivar una playlist.
        public string GCBibliotecaPlaylistCambiarEstatus { get { return "EXEC SpOpMxDS_Biblioteca_Playlist_CambiarEstatus @id_playlist, @id_estatus, @id_usuario, @version_registro"; } }

        #endregion

        #region Programación de Contenidos

        // SP para consultar la configuración general del calendario.
        public string GCCalendarioObtenerConfiguracion { get { return "EXEC SpOpMxDS_Calendario_ObtenerConfiguracion @id_calendario"; } }

        // SP para guardar la configuración general del calendario.
        public string GCCalendarioGuardarConfiguracion { get { return "EXEC SpOpMxDS_Calendario_GuardarConfiguracion @id_calendario, @hora_apertura, @hora_cierre, @id_playlist_predeterminada, @id_usuario, @version_registro"; } }

        // SP para consultar las programaciones de un calendario por período.
        public string GCCalendarioListarProgramaciones { get { return "EXEC SpOpMxDS_Calendario_ListarProgramaciones @id_calendario, @fecha_inicio, @fecha_fin"; } }

        // SP para consultar las cifras de los KPI's del calendario.
        public string GCConsultaCifrasKPICalendario { get { return "EXEC SpOpMxDS_Calendario_ObtenerKPIs @id_calendario, @fecha_inicio, @fecha_fin"; } }

        // SP para crear o actualizar una programación de contenido.
        public string GCCalendarioGuardarProgramacion { get { return "EXEC SpOpMxDS_Calendario_GuardarProgramacion @id_programacion, @id_calendario, @id_playlist, @fecha_inicio, @fecha_fin, @id_usuario, @version_registro"; } }

        // SP para eliminar una programación de contenido.
        public string GCCalendarioEliminarProgramacion { get { return "EXEC SpOpMxDS_Calendario_EliminarProgramacion @id_programacion, @id_calendario, @id_usuario, @version_registro"; } }

        // SP para validar las fechas destino y los conflictos de una replicación.
        public string GCCalendarioValidarReplicacion { get { return "EXEC SpOpMxDS_Calendario_ValidarReplicacion @id_calendario, @fecha_origen, @fecha_inicio, @fecha_fin, @dias_semana, @id_usuario"; } }

        // SP para replicar las programaciones conservando o reemplazando las existentes.
        public string GCCalendarioReplicarProgramacion { get { return "EXEC SpOpMxDS_Calendario_ReplicarProgramacion @id_calendario, @fecha_origen, @fecha_inicio, @fecha_fin, @dias_semana, @id_usuario, @reemplazar_existentes, @huella_replicacion"; } }

        #endregion

        #region Player - Sincronización de Contenidos

        /// <summary>
        /// Consulta la versión disponible de contenidos y los
        /// parámetros de sincronización del Player autenticado.
        /// </summary>
        public string GCPlayerContenidoConsultarVersion { get { return "EXEC dbo.SpOpMxDS_Player_Contenido_ConsultarVersion @id_player"; } }

        /// <summary>
        /// Obtiene el manifiesto mensual de contenidos
        /// correspondiente al Player autenticado.
        /// </summary>
        public string GCPlayerContenidoObtenerManifiesto { get { return "EXEC dbo.SpOpMxDS_Player_Contenido_ObtenerManifiesto @id_player, @anio, @mes"; } }

        /// <summary>
        /// Registra un intento de sincronización de contenidos.
        /// </summary>
        public string GCPlayerContenidoIniciarSincronizacion { get { return "EXEC dbo.SpOpMxDS_Player_Contenido_IniciarSincronizacion @id_player, @version_objetivo, @periodo_objetivo, @total_archivos, @total_bytes"; }  }

        /// <summary>
        /// Solicita una autorización temporal de descarga.
        /// </summary>
        public string GCPlayerContenidoSolicitarDescarga { get { return "EXEC dbo.SpOpMxDS_Player_Contenido_SolicitarDescarga @id_player, @version_objetivo, @total_archivos, @total_bytes, @id_intento_sincronizacion"; } }

        /// <summary>
        /// Renueva una autorización de descarga vigente.
        /// </summary>
        public string GCPlayerContenidoRenovarDescarga { get { return "EXEC dbo.SpOpMxDS_Player_Contenido_RenovarDescarga @id_player, @token_descarga"; } }

        /// <summary>
        /// Registra el progreso, validación, aplicación o error
        /// de un intento de sincronización.
        /// </summary>
        public string GCPlayerContenidoReportarSincronizacion { get { return "EXEC dbo.SpOpMxDS_Player_Contenido_ReportarSincronizacion @id_player, @id_intento_sincronizacion, @version_contenido, @periodo, @evento, @archivos_descargados, @bytes_descargados, @token_descarga, @mensaje_error"; } }

        /// <summary>
        /// Valida la autorización de descarga de un archivo multimedia.
        /// </summary>
        public string GCPlayerContenidoAutorizarArchivo { get { return "EXEC dbo.SpOpMxDS_Player_Contenido_AutorizarArchivo @id_player, @id_intento_sincronizacion, @token_descarga, @id_archivo"; } }

        #endregion

        #region Agent
        /// <summary>
        /// Registra un nuevo token de autenticación para un Player,
        /// utilizando su hash SHA-256.
        /// </summary>
        public string GCEmitirTokenPlayer
        {
            get
            {
                return @"DECLARE @TokenHash BINARY(32);

                 SET @TokenHash = CONVERT(BINARY(32), @hash_hex, 2);

                 EXEC SpOpMxDS_EmitirTokenPlayer
                     @id_player = @id_player,
                     @token_hash = @TokenHash;";
            }
        }

        /// <summary>
        /// Consulta el Player asociado a un token vigente.
        /// </summary>
        public string GCValidarTokenConsultaPlayer
        {
            get
            {
                return @"DECLARE @TokenHash BINARY(32);
                            SET @TokenHash = CONVERT(BINARY(32), @hash_hex, 2);
                        EXEC SpOpMxDS_ValidarTokenConsultaPlayer @token_hash = @TokenHash;";
            }
        }

        /// <summary>
        /// Consulta para obtener la unida de almacenamiento del player.
        /// </summary>
        public string GCObtenerUnidadAlmacenamientoPlayer
        {
            get
            {
                return "EXEC SpOpMxDS_ObtenerUnidadAlmacenamientoPlayer @id_player;";
            }
        }

        /// <summary>
        /// Actualiza la información del player.
        /// </summary>
        public string GCActualizarInformacionPlayer
        {
            get
            {
                return @"
                    EXEC SpOpMxDS_ActualizarInformacionPlayer
                        @id_player,
                        @id_estatus_player,
                        @modelo_player,
                        @numero_serie,
                        @direccion_mac,
                        @ip_player,
                        @version_agent,                        
                        @id_estado_sincronizacion,
                        @ultimo_estado_reproductor,
                        @ultimo_contenido_reportado,
                        @ultima_playlist_reportada,
                        @capacidad_almacenamiento,
                        @ultimo_espacio_disponible;
                ";
            }
        }

        /// <summary>
        /// Registra una solicitud de comando dirigida a todos los Players.
        /// </summary>
        public string GCCrearComandoPlayer = "EXEC SpOpMxDS_CrearComandoPlayer @codigo_tipo_comando, @minutos_expiracion, @id_player, @codigo_alcance";

        /// <summary>
        /// Consulta los comandos pendientes de un Player específico. Cada Raspberry consultara únicamente los comandos 
        /// que tiene asignados.
        /// </summary> 
        public string GCObtenerComandosPendientesPlayer = "EXEC SpOpMxDS_ObtenerComandosPendientesPlayer @id_player";

        /// <summary>
        /// Registra el inicio de ejecución de un comando por un Player.
        /// </summary>
        public string GCIniciarComandoPlayer = "EXEC SpOpMxDS_IniciarComandoPlayer @id_comando_player, @id_player";

        /// <summary>
        /// Consulta el estatus de un comando
        /// </summary>
        public string GCConsultarEstadoComandoPlayer = "EXEC SpOpMxDS_ConsultarEstadoComandoPlayer @id_comando_player, @id_player";

        /// <summary>
        /// Registra el resultado de un comando ejecutado por un Player y actualiza el estado general de la solicitud.
        /// </summary>
        public string GCFinalizarComandoPlayer = "EXEC SpOpMxDS_FinalizarComandoPlayer @id_comando_player, @id_player, @codigo_resultado, @mensaje_resultado";

        /// <summary>
        /// Consulta el progreso general de una solicitud de comandos y sus detalles.
        /// </summary>
        public string GCObtenerProgresoComandoPlayer = "EXEC SpOpMxDS_ObtenerProgresoComandoPlayer @id_comando_player";

        /// <summary>
        /// Consulta si existe una solicitud de comando Player activa y vigente para un tipo de comando específico.
        /// </summary>
        public string GCObtenerComandoPlayerActivo = "EXEC SpOpMxDS_ObtenerComandoPlayerActivo @codigo_tipo_comando";

        /// <summary>
        /// Registra o recupera una solicitud de vinculación
        /// enviada por DigitalSignage.Agent.
        /// </summary>
        public string GCRegistrarSolicitudVinculacion = "EXEC SpOpMxDS_RegistrarSolicitudVinculacionPlayer @numero_serie, @clave_publica;";
           
        /// <summary>
        /// Recuperar estatus de una solicitud de vinculación
        /// enviada por DigitalSignage.Agent.
        /// </summary>
        public string GCConsultarEstadoVinculacionPlayer = "EXEC SpOpMxDS_ConsultarEstadoVinculacionPlayer @numero_serie, @clave_publica;";
           


        #endregion

        #region SQLFunctions
        //Ejecutar un query de resultado simple
        public string ExecuteSingleSelectQuery(string commandText, Dictionary<string, string> parameters)
        {
            string result = string.Empty;
            using (SqlConnection myConnection = new SqlConnection(ConfigurationManager.ConnectionStrings["DefaultConnection"].ConnectionString))
            {
                try
                {
                    myConnection.Open();

                    using (SqlCommand command = new SqlCommand(commandText, myConnection))
                    {
                        if (parameters != null && parameters.Count > 0)
                        {
                            foreach (var parameter in parameters)
                            {
                                command.Parameters.AddWithValue("@" + parameter.Key, parameter.Value);
                            }
                        }

                        command.CommandType = CommandType.Text;

                        // Ejecuta el comando y obtén el resultado
                        result = (string)command.ExecuteScalar();
                    }
                }
                finally
                {
                    if (myConnection.State == ConnectionState.Open)
                    {
                        myConnection.Close();
                    }
                }
            }

            return result;
        }
        
        //Ejecutar query de resultado multiple en formato JSONSTRING
        public string ExecuteProcedure(string commandText, Dictionary<string, string> parameters)
        {
            string result = string.Empty;
            using (SqlConnection myConnection = new SqlConnection(ConfigurationManager.ConnectionStrings["DefaultConnection"].ConnectionString))
            {
                try
                {
                    myConnection.Open();

                    using (SqlCommand cmd = new SqlCommand(commandText, myConnection))
                    {
                        cmd.CommandTimeout = 240;

                        if (parameters != null && parameters.Count > 0)
                        {
                            foreach (var parameter in parameters)
                            {
                                if (parameter.Value == null)
                                {
                                    cmd.Parameters.AddWithValue("@" + parameter.Key, DBNull.Value);
                                }
                                else
                                {
                                    cmd.Parameters.AddWithValue("@" + parameter.Key, parameter.Value);
                                }
                            }
                        }
                        cmd.CommandType = CommandType.Text;

                        using (SqlDataReader reader = cmd.ExecuteReader())
                        {
                            using (StringWriter sw = new StringWriter())
                            using (JsonTextWriter jsonWriter = new JsonTextWriter(sw))
                            {
                                DataTable dtDocuments = new DataTable();
                                dtDocuments.Load(reader);

                                JsonSerializer serializer = new JsonSerializer();
                                serializer.Serialize(jsonWriter, dtDocuments);
                                result = sw.ToString();

                                //JsonSerializer serializer = new JsonSerializer
                                //{
                                //    // Configuraciones para escapar caracteres conflictivos y mejorar legibilidad
                                //    StringEscapeHandling = StringEscapeHandling.EscapeNonAscii,
                                //    Formatting = Formatting.Indented // Cambiar a None si no necesitas el formato legible
                                //};
                            }
                        }
                    }
                }
                catch (Exception E)
                {
                    StringBuilder Error = new StringBuilder();
                    Error.Append("Error: ");
                    Error.Append(E.Message ?? "");
                    Error.Append(E.InnerException != null ? E.InnerException.ToString() : "");
                    result = Error.ToString();
                }
                finally
                {
                    if (myConnection.State == ConnectionState.Open)
                    {
                        myConnection.Close();
                    }
                }
            }

            return result;
        }

        /// <summary>
        /// Ejecuta un procedimiento almacenado que devuelve múltiples
        /// conjuntos de resultados y conserva su orden original.
        /// </summary>
        /// <param name="commandText">Comando SQL parametrizado.</param>
        /// <param name="parameters">Parámetros del procedimiento.</param>
        /// <returns>
        /// Arreglo JSON con los conjuntos de resultados.
        /// En caso de error, devuelve el mensaje con prefijo Error:.
        /// </returns>
        public string ExecuteProcedureMultiple(string commandText, Dictionary<string, string> parameters)
        {
            try
            {
                using (SqlConnection myConnection = new SqlConnection(
                    ConfigurationManager.ConnectionStrings["DefaultConnection"].ConnectionString))
                {
                    using (SqlCommand cmd = new SqlCommand(commandText, myConnection))
                    {
                        cmd.CommandType = CommandType.Text;
                        cmd.CommandTimeout = 240;

                        if (parameters != null)
                        {
                            foreach (var parameter in parameters)
                            {
                                cmd.Parameters.AddWithValue(
                                    "@" + parameter.Key,
                                    (object)parameter.Value ?? DBNull.Value
                                );
                            }
                        }

                        using (SqlDataAdapter adapter = new SqlDataAdapter(cmd))
                        using (DataSet dataSet = new DataSet())
                        {
                            // Recuperar todos los conjuntos de resultados.
                            adapter.Fill(dataSet);

                            var resultados = new List<object>();

                            foreach (DataTable tabla in dataSet.Tables)
                            {
                                resultados.Add(tabla);
                            }

                            return JsonConvert.SerializeObject(resultados);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                return "Error: " + ex.Message +
                    (ex.InnerException != null
                        ? " | " + ex.InnerException.ToString()
                        : string.Empty);
            }
        }

        #endregion

        #region AditionalClassModel
        public class JsonResponse
        {
            public string Status { get; set; }
            public string Message { get; set; }
            public object Data { get; set; }
            public object Data2 { get; set; }
            public object Data3 { get; set; }
            public string ExtraData { get; set; }
            public string Other { get; set; }
        }

        public Dictionary<string, string> RequestParameters { get; set; }

        #endregion
    }
}