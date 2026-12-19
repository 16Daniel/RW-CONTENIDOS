class ProgramacionContenidosMultimedia {

    constructor() {

        this.contenedor = $("#programacion-contenidos-multimedia");

        // Estado general del módulo.
        this.idCalendario = 1;
        this.configuracion = null;
        this.playlists = [];
        this.programaciones = [];

        // Estado del calendario.
        this.fechaSeleccionada = new Date();
        this.vistaActual = "dia";

        // Control de procesos.
        this.inicializado = false;
        this.procesando = false;

        this.calendario = new CalendarioProgramacion(this);

        this.temporizadorBusquedaPlaylists = null;
    }

    async init() {

        if (!this.contenedor.length || this.inicializado)
            return;

        this.inicializado = true;

        Loading();

        try {

            this.limpiarDatosIniciales();

            await this.obtenerConfiguracionCalendario();
            await this.cargarPlaylists();

            this.inicializarBusquedaPlaylists();

            await this.cargarKPICalendario();
            await this.calendario.init(); // Se carga la inicializacion de la clase calendario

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

    async obtenerConfiguracionCalendario() {

        const response = await $.ajax({

            url: this.contenedor.attr("ObtenerConfiguracionCalendario"),
            type: "GET",
            cache: false,
            data: {
                id_calendario: this.idCalendario
            }
        });

        this.validarRespuesta(response);

        this.configuracion = response.Data;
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

        const tarjeta = $("<button>", {
            type: "button",
            class: "pc-playlist",
            draggable: "true",
            "data-id-playlist": playlist.id_playlist,
            title: playlist.nombre
        });

        tarjeta[0].style.setProperty("--pc-color", color);

        tarjeta.append(

            $("<i>", { class: "fa-solid fa-list-ul" }),
            $("<span>").append( 
                $("<strong>").text(playlist.nombre),
                $("<small>").text(`${cantidadVideos} ${cantidadVideos === 1 ? "video" : "videos"}`)
            )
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

            return [
                error.responseJSON.Message,
                error.responseJSON.ExceptionMessage
            ].filter(Boolean).join("\n");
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

const ProgramacionContenidosMultimediaCs =
    new ProgramacionContenidosMultimedia();

$(document).ready(async function () {

    await ProgramacionContenidosMultimediaCs.init();
});