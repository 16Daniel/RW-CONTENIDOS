class ProgramacionContenidosMultimedia {

    constructor() {

        this.contenedor = $("#programacion-contenidos-multimedia");

        // Estado general del módulo.
        this.idCalendario = null;
        this.configuracion = null;
        this.playlists = [];
        this.programaciones = [];

        // Estado del calendario.
        this.fechaSeleccionada = new Date();
        this.vistaActual = "dia";

        // Control de procesos.
        this.inicializado = false;
        this.procesando = false;

        // Creación de instancia para calendarización
        this.calendario = new CalendarioProgramacion(this);

        // Creacion de instancia para programaciones en calendario
        this.editor = new ProgramacionEditor(this);

        // Instancia para replicación de programaciones.
        this.replicacion = new ProgramacionReplicacion(this);

        this.temporizadorBusquedaPlaylists = null;

    }

    /**
    * Inicializa el módulo de programación de contenidos.
    * Permite operar tanto con un calendario existente
    * como en una instalación sin configuración inicial.
    */
    async init() {

        if (!this.contenedor.length || this.inicializado)
            return;

        this.inicializado = true;

        Loading();

        try {

            this.limpiarDatosIniciales();

            // Consultar si existe el Calendario General.
            const configurado = await this.obtenerConfiguracionCalendario();

            // Cargar los recursos necesarios para la configuración.
            await this.cargarPlaylists();

            this.inicializarBusquedaPlaylists();
            this.inicializarConfiguracionCalendario();  

            // Actualizar la disponibilidad de las operaciones.
            this.actualizarEstadoConfiguracion();

            // Inicializar el calendario únicamente cuando exista.
            if (configurado) {

                await this.cargarKPICalendario();
                await this.calendario.init();

                this.editor.init();
                this.replicacion.init();
            }

        } catch (error) {

            Alerts.error(
                this.limpiarMensajeError(this.obtenerMensajeError(error))
            );

        } finally {

            StopLoading();
        }
    }

    // ======================================================
    // CONFIGURACIÓN GENERAL
    // ======================================================

    /**
    * Consulta la configuración del Calendario General.
    * Identifica si la plataforma requiere una configuración inicial.
    *
    * @returns {Promise<boolean>} Indica si existe un calendario.
    */
    async obtenerConfiguracionCalendario() {

        const response = await $.ajax({

            url: this.contenedor.attr("ObtenerConfiguracionCalendario"),
            type: "GET",
            cache: false
        });

        // Identificar una instalación sin configuración inicial.
        if (response?.Status === "OK" &&
            response.Configurado === false &&
            response.Data === null) {

            this.idCalendario = null;
            this.configuracion = null;

            return false;
        }

        // Validar la respuesta y conservar los errores reales.
        this.validarRespuesta(response);

        const idCalendario = Number(response.Data.id_calendario);

        if (!Number.isInteger(idCalendario) || idCalendario <= 0) {

            throw new Error(
                "El servidor devolvió un identificador de calendario no válido."
            );
        }

        this.idCalendario = idCalendario;
        this.configuracion = response.Data;

        return true;
    }

    /**
    * Habilita las operaciones cuando existe un calendario configurado.
    */
    actualizarEstadoConfiguracion() {

        const configurado = this.configuracion !== null && this.idCalendario !== null;

        $("#btnReplicarProgramacion, #btnNuevaProgramacion").prop("disabled", !configurado);
        $("#txtBuscarPlaylistProgramacion").prop("disabled", !configurado);
        $("#playlistsProgramacion").find(".pc-playlist").prop("disabled", !configurado).attr("draggable", configurado ? "true" : "false");
        $("#tabCalendarioDia, #tabCalendarioMes, #tabCalendarioAnio").prop("disabled", !configurado);

        if (!configurado) {

            $("#btnPeriodoAnterior, #btnPeriodoSiguiente, #btnCalendarioHoy").prop("disabled", true);

            $("#kpiHorarioOperativo").text("Sin configurar");
            $("#kpiTotalProgramaciones").text("0");
            $("#kpiPlaylistPredeterminada").text("Sin configurar");

            $("#tituloPeriodoCalendario").text("Configura el calendario para comenzar");

        } else {

            this.calendario.actualizarControlesNavegacion();
        }
    }
    /** Registra los eventos del modal de configuración general. */
    inicializarConfiguracionCalendario() {

        const modal = $("#modalConfiguracionCalendario");
        const formulario = $("#frmConfiguracionCalendario");

        modal.off("show.bs.modal.configuracion").on("show.bs.modal.configuracion", (event) => {
            if (this.procesando || this.calendario.navegando || this.editor.guardando || this.calendario.ajusteProgramacion) {
                event.preventDefault();
                return;
            }
            this.prepararConfiguracionCalendario();
        });

        modal.off("hide.bs.modal.configuracion").on("hide.bs.modal.configuracion", (event) => {
            if (this.procesando) {
                event.preventDefault();
                return;
            }
            if (document.activeElement && event.currentTarget.contains(document.activeElement)) {
                document.activeElement.blur();
            }
        });

        formulario.off("submit.configuracion").on("submit.configuracion", event => event.preventDefault());
        formulario.off("input.configuracion change.configuracion").on("input.configuracion change.configuracion", "input, select", () => {
            this.actualizarResumenConfiguracion();
            this.validarConfiguracionCalendario();
        });

        $("#btnGuardarConfiguracionCalendario").off("click.configuracion").on("click.configuracion", async () => {
            await this.guardarConfiguracionCalendario();
        });
    }

    /** Carga los valores actuales y reutiliza el catálogo de playlists en memoria. */
    /**
     * Prepara el formulario de configuración general.
     * Admite tanto la creación inicial como la edición.
     */
    prepararConfiguracionCalendario() {

        const formulario = $("#frmConfiguracionCalendario");

        formulario[0].reset();
        formulario.removeClass("was-validated");

        formulario.find("input, select").each(function () {

            this.setCustomValidity("");
            $(this).removeClass("is-valid is-invalid");
        });

        // Cargar las playlists activas con contenido multimedia.
        const select = $("#ddlPlaylistPredeterminada").empty();

        select.append($("<option>", { value: "", text: "Seleccionar playlist" }));

        this.playlists.filter(item => Number(item.id_estatus) === 1 && Number(item.cantidad_videos) > 0).forEach(item => {

            select.append($("<option>", { value: item.id_playlist, text: item.nombre}));
        });

        // Cargar los valores existentes o preparar la configuración inicial.
        $("#txtHoraApertura").val( this.configuracion ? this.formatearHora(this.configuracion.hora_apertura) : "");

        $("#txtHoraCierre").val(this.configuracion ? this.formatearHora(this.configuracion.hora_cierre) : "");

        select.val(String(this.configuracion?.id_playlist_predeterminada ?? ""));

        this.actualizarResumenConfiguracion();
        this.validarConfiguracionCalendario(false);
    }

    /** Calcula la duración en minutos, considerando el cierre al día siguiente. */
    obtenerDuracionHorarioOperativo() {

        const apertura = $("#txtHoraApertura").val();
        const cierre = $("#txtHoraCierre").val();
        const formato = /^([01]\d|2[0-3]):[0-5]\d$/;
        if (!formato.test(apertura) || !formato.test(cierre) || apertura === cierre)
            return null;

        const minutos = hora => Number(hora.substring(0, 2)) * 60 + Number(hora.substring(3, 5));
        return (minutos(cierre) - minutos(apertura) + 1440) % 1440;
    }

    /** Actualiza la duración y la información visual de la playlist seleccionada. */
    actualizarResumenConfiguracion() {

        const duracion = this.obtenerDuracionHorarioOperativo();
        $("#duracionHorarioOperativo").text(duracion === null ? "—" : `${Math.floor(duracion / 60)} h ${duracion % 60} min`);

        const id = Number($("#ddlPlaylistPredeterminada").val());
        const playlist = this.playlists.find(item => Number(item.id_playlist) === id && Number(item.id_estatus) === 1 && Number(item.cantidad_videos) > 0);
        $("#infoPlaylistPredeterminada").toggleClass("d-none", !playlist).toggleClass("d-flex", !!playlist);
        $("#nombrePlaylistPredeterminada").text(playlist?.nombre ?? "");
        $("#totalVideosPlaylistPredeterminada").text(playlist ? `${playlist.cantidad_videos} ${Number(playlist.cantidad_videos) === 1 ? "video" : "videos"}` : "");
        $("#colorPlaylistPredeterminada").css("background-color", playlist && /^#[0-9a-f]{6}$/i.test(playlist.color_hex) ? playlist.color_hex : "#94A3B8");
    }

    /**
    * Valida los campos y las reglas de negocio
    * de la configuración general del calendario.
    *
    * @param {boolean} mostrarErrores Indica si se muestran errores.
    * @returns {boolean} Estado de validez de la configuración.
    */
    validarConfiguracionCalendario(mostrarErrores = true) {

        const formulario = $("#frmConfiguracionCalendario");

        // Limpiar las validaciones anteriores.
        $("#alertaHorarioConfiguracion").addClass("d-none");
        $("#tituloAlertaHorarioConfiguracion").empty();
        $("#mensajeAlertaHorarioConfiguracion").empty();

        formulario.removeClass("was-validated");

        formulario.find("input, select").each(function () {

            this.setCustomValidity("");
            $(this).removeClass("is-invalid");
        });

        const apertura = $("#txtHoraApertura").val();
        const cierre = $("#txtHoraCierre").val();
        const id = Number($("#ddlPlaylistPredeterminada").val());

        const formato = /^([01]\d|2[0-3]):[0-5]\d$/;

        let mensajeHorario = "";

        // Validar el horario operativo.
        if (!formato.test(apertura) && !formato.test(cierre)) {

            mensajeHorario = "Ingresa una hora de apertura y cierre válidas.";

        } else if (!formato.test(apertura)) {

            mensajeHorario = "Ingresa una hora de apertura válida.";

        } else if (!formato.test(cierre)) {

            mensajeHorario = "Ingresa una hora de cierre válida.";

        } else if (apertura === cierre) {

            mensajeHorario = "La hora de cierre debe ser diferente de la apertura.";
        }

        const horarioValido = mensajeHorario === "";

        // Mostrar todos los errores de horario en una sola alerta.
        if (!horarioValido && mostrarErrores) {

            $("#tituloAlertaHorarioConfiguracion").text("Horario no válido");
            $("#mensajeAlertaHorarioConfiguracion").text(mensajeHorario);
            $("#alertaHorarioConfiguracion").removeClass("d-none");
        }

        // Validar la playlist predeterminada.
        const playlist = this.playlists.find(item =>
            Number(item.id_playlist) === id &&
            Number(item.id_estatus) === 1 &&
            Number(item.cantidad_videos) > 0
        );

        if (!playlist) {

            const campo = $("#ddlPlaylistPredeterminada");
            const mensaje = "Selecciona una playlist activa con videos.";

            campo[0].setCustomValidity(mensaje);
            campo.siblings(".invalid-feedback").text(mensaje);

            if (mostrarErrores) {

                campo.addClass("is-invalid");
            }
        }

        // Verificar si existen cambios en la configuración.
        // Una configuración inicial siempre representa un nuevo registro.
        const cambios = !this.configuracion ||
            apertura !== this.formatearHora(this.configuracion.hora_apertura) ||
            cierre !== this.formatearHora(this.configuracion.hora_cierre) ||
            id !== Number(this.configuracion.id_playlist_predeterminada);

        // Combinar las validaciones del formulario y reglas de negocio.
        const valido = formulario[0].checkValidity() && horarioValido && this.obtenerDuracionHorarioOperativo() !== null && !!playlist && cambios;

        $("#btnGuardarConfiguracionCalendario").prop("disabled", !valido || this.procesando);

        return valido;
    }

    /**
    * Guarda la configuración general del calendario.
    * Permite crear la configuración inicial o actualizar
    * una existente con control de concurrencia.
    */
    async guardarConfiguracionCalendario() {

        if (this.procesando ||
            this.calendario.navegando ||
            this.editor.guardando ||
            this.calendario.ajusteProgramacion ||
            !this.validarConfiguracionCalendario())
            return;

        const esConfiguracionInicial = this.idCalendario === null;

        const datos = {
            id_calendario: this.idCalendario,
            hora_apertura: $("#txtHoraApertura").val(),
            hora_cierre: $("#txtHoraCierre").val(),
            id_playlist_predeterminada: Number(
                $("#ddlPlaylistPredeterminada").val()
            ),
            version_registro: this.configuracion?.version_registro ?? null
        };

        const modal = $("#modalConfiguracionCalendario");
        const controles = modal.find("input, select, button");

        let guardado = false;

        this.procesando = true;
        controles.prop("disabled", true);

        Loading();

        try {

            const response = await $.ajax({
                url: this.contenedor.attr("GuardarConfiguracionCalendario"),
                type: "POST",
                data: datos
            });

            this.validarRespuesta(response);

            guardado = true;

            // Recuperar la configuración persistida en SQL Server.
            const configurado = await this.obtenerConfiguracionCalendario();

            if (!configurado) {

                throw new Error(
                    "No fue posible recuperar la configuración guardada."
                );
            }

            if (esConfiguracionInicial) {

                // Inicializar los componentes que estaban pendientes.
                await this.cargarKPICalendario();
                await this.calendario.init();
                this.editor.init();
                this.replicacion.init();

            } else {

                // Actualizar los componentes existentes.
                await this.calendario.cargarProgramaciones();
                this.calendario.renderizarVistaActual();
                await this.cargarKPICalendario();
            }

            // Habilitar las operaciones del calendario.
            this.actualizarEstadoConfiguracion();
            this.procesando = false;
            bootstrap.Modal.getOrCreateInstance(modal[0]).hide();
            Alerts.success(response.Message, "Guardar configuración");

        } catch (error) {

            const mensaje = this.limpiarMensajeError(
                this.obtenerMensajeError(error)
            );

            if (guardado) {

                this.procesando = false;
                bootstrap.Modal.getOrCreateInstance(modal[0]).hide();
                Alerts.error("La configuración fue guardada, pero no fue posible " + "actualizar toda la información. Recarga la página.\n\n" + mensaje);

            } else {

                Alerts.error(mensaje);
            }

        } finally {

            this.procesando = false;

            controles.prop("disabled", false);

            if (guardado) {

                $("#btnGuardarConfiguracionCalendario").prop("disabled", true);

            } else {

                this.validarConfiguracionCalendario(false);
            }

            StopLoading();
        }
    }

    // ======================================================
    // PLAYLISTS
    // ======================================================

    async cargarPlaylists() {

        const response = await $.ajax({

            url: this.contenedor.attr("ListarPlaylists"),
            type: "GET",
            cache: false,
            data: {
                busqueda: "",
                id_estatus: 1
            }
        });

        this.validarRespuesta(response);

        if (!Array.isArray(response.Data)) {

            throw new Error(
                "El servidor no devolvió un listado válido de playlists."
            );
        }

        this.playlists = response.Data;

        this.llenarSelectPlaylists();
        this.renderizarPlaylists();
    }

    llenarSelectPlaylists() {

        const select = $("#ddlPlaylistProgramacion");

        select.empty();

        select.append(
            $("<option>", {
                value: "",
                text: "Seleccionar playlist"
            })
        );

        this.playlists.forEach(playlist => {

            select.append(
                $("<option>", {
                    value: playlist.id_playlist,
                    text: playlist.nombre
                })
            );
        });
    }

    // ======================================================
    // KPI DEL CALENDARIO
    // ======================================================

    async cargarKPICalendario() {

        const periodo = this.obtenerPeriodoActual();

        const response = await $.ajax({

            url: this.contenedor.attr("ObtenerCifrasKPICalendario"),
            type: "GET",
            cache: false,
            data: {
                id_calendario: this.idCalendario,
                fecha_inicio: periodo.fechaInicio,
                fecha_fin: periodo.fechaFin
            }
        });

        this.validarRespuesta(response);

        const data = response.Data;

        const horaApertura = this.formatearHora(data.hora_apertura);
        const horaCierre = this.formatearHora(data.hora_cierre);

        $("#kpiHorarioOperativo").text(`${horaApertura} – ${horaCierre}`);

        $("#kpiTotalProgramaciones").text(data.total_programaciones);

        $("#kpiPlaylistPredeterminada").text(data.playlist_predeterminada || "Sin configurar");

        const etiquetas = {
            dia: "Programaciones del día",
            mes: "Programaciones del mes",
            anio: "Programaciones del año"
        };

        $("#kpiTotalProgramacionesLabel").text(etiquetas[this.vistaActual]);
    }

    // ======================================================
    // PERÍODOS DEL CALENDARIO
    // ======================================================

    obtenerPeriodoActual() {

        const anio = this.fechaSeleccionada.getFullYear();
        const mes = this.fechaSeleccionada.getMonth();
        const dia = this.fechaSeleccionada.getDate();

        let fechaInicio;
        let fechaFin;

        switch (this.vistaActual) {

            case "mes":

                fechaInicio = new Date(anio, mes, 1);
                fechaFin = new Date(anio, mes + 1, 1);

                break;

            case "anio":

                fechaInicio = new Date(anio, 0, 1);
                fechaFin = new Date(anio + 1, 0, 1);

                break;

            default:

                fechaInicio = new Date(anio, mes, dia);
                fechaFin = new Date(anio, mes, dia + 1);

                break;
        }

        return {
            fechaInicio: this.formatearFecha(fechaInicio),
            fechaFin: this.formatearFecha(fechaFin)
        };
    }

    // ======================================================
    // PANEL LATERAL DE PLAYLISTS
    // ======================================================

    /**
    * Renderiza las playlists disponibles en el panel lateral.
    *
    * @param {Array} playlists Listado de playlists a mostrar.
    */
    renderizarPlaylists(playlists = this.playlists) {

        const contenedor = $("#playlistsProgramacion");
        const fragmento = document.createDocumentFragment();

        playlists.forEach(playlist => {
            fragmento.appendChild(this.crearTarjetaPlaylist(playlist)[0]);
        });

        contenedor.empty().append(fragmento);

        $("#totalPlaylistsProgramacion").text(`(${playlists.length})`);
    }

    /**
    * Construye una tarjeta de playlist utilizando
    * las clases CSS existentes.
    *
    * @param {Object} playlist Información de la playlist.
    * @returns {jQuery} Tarjeta multimedia.
    */
    crearTarjetaPlaylist(playlist) {

        const cantidadVideos = Number(playlist.cantidad_videos);
        const color = /^#[0-9A-F]{6}$/i.test(playlist.color_hex) ? playlist.color_hex : "#94A3B8";
        const tarjeta = $("<button>", { type: "button", class: "pc-playlist", draggable: "true", "data-id-playlist": playlist.id_playlist, title: playlist.nombre });
        tarjeta[0].style.setProperty("--pc-color", color);

        tarjeta.append(
            $("<i>", { class: "fa-solid fa-list-ul" }),
            $("<span>").append($("<strong>").text(playlist.nombre), $("<small>").text(`${cantidadVideos} ${cantidadVideos === 1 ? "video" : "videos"}`))
        );

        return tarjeta;
    }

    /**
    * Registra el evento de búsqueda local de playlists,
    * evitando duplicar manejadores de eventos.
    */
    inicializarBusquedaPlaylists() {

        $("#txtBuscarPlaylistProgramacion").off("input.programacion").on("input.programacion", () => {

            clearTimeout(this.temporizadorBusquedaPlaylists);
            this.temporizadorBusquedaPlaylists = setTimeout(() => {
                this.temporizadorBusquedaPlaylists = null;
                this.filtrarPlaylists();
            }, 200);
        });
    }

    /**
    * Filtra las playlists cargadas en memoria sin
    * realizar solicitudes adicionales al servidor.
    */
    filtrarPlaylists() {

        const busqueda = this.normalizarTexto($("#txtBuscarPlaylistProgramacion").val());
        const playlistsFiltradas = this.playlists.filter(playlist => {

            return this.normalizarTexto(playlist.nombre).includes(busqueda);
        });
        this.renderizarPlaylists(playlistsFiltradas);
    }
    /**
    * Normaliza un texto para realizar búsquedas independientes
    * de mayúsculas, acentos y espacios consecutivos.
    *
    * @param {string} texto Texto a normalizar.
    * @returns {string} Texto normalizado.
    */
    normalizarTexto(texto) {

        return String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").toLowerCase().trim();
    }

    // ======================================================
    // FUNCIONES GENERALES
    // ======================================================

    formatearFecha(fecha) {

        const anio = fecha.getFullYear();
        const mes = String(fecha.getMonth() + 1).padStart(2, "0");
        const dia = String(fecha.getDate()).padStart(2, "0");

        return `${anio}-${mes}-${dia}`;
    }

    formatearHora(hora) {

        if (typeof hora === "string" && /^\d{2}:\d{2}/.test(hora)) {

            return hora.substring(0, 5);
        }

        throw new Error(
            "El servidor devolvió un formato de hora no válido."
        );
    }

    validarRespuesta(response) {

        if (!response) {

            throw new Error("No se recibió respuesta del servidor.");
        }

        if (response.Status !== "OK") {

            const mensaje = [
                response.Message,
                response.ExceptionMessage
            ].filter(Boolean).join("\n");

            throw new Error(mensaje || "La operación no pudo completarse.");
        }

        if (response.Data == null) {

            throw new Error("El servidor no devolvió información.");
        }
    }

    obtenerMensajeError(error) {

        if (error?.responseJSON?.Message) {

            return [error.responseJSON.Message, error.responseJSON.ExceptionMessage].filter(Boolean).join("\n");
        }

        if (error?.message)
            return error.message;

        if (error?.responseText)
            return error.responseText;

        if (error?.statusText)
            return error.statusText;

        return typeof error === "string" ? error : "No fue posible completar la solicitud.";
    }

    limpiarDatosIniciales() {

        $("#kpiHorarioOperativo").text("—");
        $("#kpiTotalProgramaciones").text("—");
        $("#kpiPlaylistPredeterminada").text("—");

        $("#totalPlaylistsProgramacion").text("(0)");
        $("#playlistsProgramacion").empty();

        $("#calendarioDiario").find(".pc-hours").empty();
        $("#bloquesCalendarioDiario").empty();
        $("#calendarioMensual").empty();
        $("#calendarioAnual").empty();
    }

    limpiarMensajeError(mensaje) {

        return String(mensaje || "").replace(/^(?:\s*Error:\s*)+/i, "").trim();
    }
}

const ProgramacionContenidosMultimediaCs = new ProgramacionContenidosMultimedia();

$(document).ready(async function () {

    await ProgramacionContenidosMultimediaCs.init();
});