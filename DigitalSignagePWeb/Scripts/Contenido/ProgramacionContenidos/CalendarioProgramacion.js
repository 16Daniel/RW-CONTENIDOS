class CalendarioProgramacion {

    constructor(principal) {

        this.principal = principal;
        this.solicitudProgramaciones = null;

        this.temporizadorHoraActual = null;
        this.frameDesplazamiento = null;

        this.navegando = false;

        this.arrastrePlaylist = null;

        this.frameAutoScroll = null;
        this.posicionCursorArrastre = null;

        this.popoverProgramacion = null;
        this.ajusteProgramacion = null;
    }

    async init() {

        await this.cargarProgramaciones();
        this.renderizarCalendarioDiario();
        this.inicializarEventosNavegacion();
        this.inicializarEventosVistas();
        this.inicializarEventosCalendarioMensual();
        this.inicializarEventosCalendarioAnual();
        this.inicializarEventosArrastre();
        this.inicializarEventosAjuste();
        this.actualizarControlesNavegacion();
    }

    // ======================================================
    // CONSULTA DE PROGRAMACIONES
    // ======================================================

    /**
    * Consulta las programaciones correspondientes al
    * período seleccionado en el calendario.
    */
    async cargarProgramaciones() {

        const periodo = this.principal.obtenerPeriodoActual();

        if (this.solicitudProgramaciones) {

            this.solicitudProgramaciones.abort();
        }

        const solicitud = $.ajax({

            url: this.principal.contenedor.attr("ListarProgramaciones"),
            type: "GET",
            cache: false,
            data: {
                id_calendario: this.principal.idCalendario,
                fecha_inicio: periodo.fechaInicio,
                fecha_fin: periodo.fechaFin
            }
        });

        this.solicitudProgramaciones = solicitud;

        try {

            const response = await solicitud;

            this.principal.validarRespuesta(response);

            if (!Array.isArray(response.Data)) {

                throw new Error("El servidor no devolvió un listado válido de programaciones.");
            }

            this.principal.programaciones = response.Data;

        } catch (error) {

            if (error.statusText !== "abort") {

                throw error;
            }

        } finally {

            if (this.solicitudProgramaciones === solicitud) {

                this.solicitudProgramaciones = null;
            }
        }
    }

    // ======================================================
    // CALENDARIO DIARIO
    // ======================================================

    /**
    * Genera las horas y los bloques de reproducción
    * correspondientes al día seleccionado.
    */
    renderizarCalendarioDiario() {

        this.ocultarPopoverProgramacion();
        const horas = $("#calendarioDiario .pc-hours");
        const contenedor = $("#bloquesCalendarioDiario");
        const configuracion = this.principal.configuracion;

        horas.empty();
        contenedor.empty();

        if (!configuracion) {

            throw new Error("No existe una configuración del calendario.");
        }

        const apertura = this.horaAMinutos(configuracion.hora_apertura);

        const cierre = this.horaAMinutos(configuracion.hora_cierre);

        // Ajustar la altura al total de horas del día.
        contenedor.css("height", "calc(24 * var(--pc-hour))");

        // Generar las horas del calendario.
        for (let hora = 0; hora < 24; hora++) {

            horas.append($("<div>").text(this.minutosAHora(hora * 60)));
        }

        const bloques = this.obtenerBloquesDiarios(apertura, cierre);

        const fragmento = document.createDocumentFragment();

        bloques.forEach(bloque => {
            fragmento.appendChild(this.crearBloqueDiario(bloque)[0]);
        });

        contenedor.append(fragmento);

        // Actualizar el encabezado con la fecha seleccionada.
        const titulo = this.principal.fechaSeleccionada
            .toLocaleDateString("es-MX", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
            });

        $("#tituloPeriodoCalendario").text(
            titulo.charAt(0).toUpperCase() + titulo.slice(1)
        );

        // Posicionar el calendario cerca del horario operativo.
        this.posicionarHorarioOperativo(apertura);

        // Mostrar y actualizar el indicador de hora actual.
        this.iniciarIndicadorHoraActual();
    }

    /**
    * Determina los intervalos operativos, programados,
    * predeterminados y fuera de horario.
    */
    obtenerBloquesDiarios(apertura, cierre) {

        const fecha = this.principal.fechaSeleccionada;

        const inicioDia = new Date(
            fecha.getFullYear(),
            fecha.getMonth(),
            fecha.getDate()
        );

        const finDia = new Date(
            fecha.getFullYear(),
            fecha.getMonth(),
            fecha.getDate() + 1
        );

        const programaciones = this.principal.programaciones.map(programacion => {

            const inicio = this.convertirFecha(programacion.fecha_inicio);

            const fin = this.convertirFecha(programacion.fecha_fin);

            return {
                ...programacion,
                inicio: inicio <= inicioDia
                    ? 0
                    : inicio.getHours() * 60
                    + inicio.getMinutes(),

                fin: fin >= finDia
                    ? 1440
                    : fin.getHours() * 60
                    + fin.getMinutes(),

                perteneceAlDia:
                    inicio < finDia && fin > inicioDia
            };
        })
            .filter(programacion =>
                programacion.perteneceAlDia
            )
            .sort((a, b) => a.inicio - b.inicio);

        // Obtener todos los puntos donde cambia un bloque.
        const limites = new Set([
            0,
            1440,
            apertura,
            cierre
        ]);

        programaciones.forEach(programacion => {

            limites.add(programacion.inicio);
            limites.add(programacion.fin);
        });

        const intervalos = [...limites]
            .sort((a, b) => a - b);

        const bloques = [];

        for (let i = 0; i < intervalos.length - 1; i++) {

            const inicio = intervalos[i];
            const fin = intervalos[i + 1];

            if (fin <= inicio)
                continue;

            const horarioOperativo = apertura < cierre

                ? inicio >= apertura && inicio < cierre

                : inicio >= apertura || inicio < cierre;

            const programacion = programaciones.find(p =>
                p.inicio <= inicio && p.fin >= fin
            );

            let bloque;

            if (!horarioOperativo) {

                bloque = {
                    tipo: "cerrado",
                    inicio,
                    fin
                };

            } else if (programacion) {

                bloque = {
                    tipo: "programado",
                    inicio,
                    fin,
                    programacion
                };

            } else {

                bloque = {
                    tipo: "predeterminado",
                    inicio,
                    fin
                };
            }

            bloques.push(bloque);
        }

        return bloques;
    }

    /**
     * Construye un bloque utilizando las clases CSS
     * existentes del calendario.
     *
     * @param {Object} bloque Información del intervalo.
     * @returns {jQuery} Bloque del calendario.
     */
    crearBloqueDiario(bloque) {

        const elemento = $("<div>", { class: "pc-block" });

        const duracionMinutos = bloque.fin - bloque.inicio;

        elemento[0].style.setProperty("--pc-start", bloque.inicio / 60);
        elemento[0].style.setProperty("--pc-length", duracionMinutos / 60);

        const horario = `${this.minutosAHora(bloque.inicio)} – ` + `${this.minutosAHora(bloque.fin)}`;

        switch (bloque.tipo) {

            case "cerrado":

                elemento.addClass("pc-closed").text("Fuera de horario");

                break;

            case "predeterminado":

                elemento.addClass("pc-default");

                elemento.append(
                    $("<div>").append(
                        $("<strong>").text("Playlist predeterminada"),
                        $("<small>").text(`${horario} · ` + this.principal.configuracion.playlist_predeterminada)
                    )
                );

                break;

            case "programado":

                const programacion = bloque.programacion;

                elemento.addClass("pc-event");
                elemento.attr("data-id-programacion", programacion.id_programacion);
                const color = /^#[0-9A-F]{6}$/i.test(programacion.color_hex) ? programacion.color_hex : "#94a3b8";
                elemento[0].style.setProperty("--pc-color", color);

                elemento.append(

                    $("<div>").append($("<strong>").text(programacion.playlist), $("<small>").text(horario))
                );

                // Mostrar acciones únicamente en programaciones
                // vigentes o futuras.
                const finProgramacion = this.convertirFecha(programacion.fecha_fin);

                if (finProgramacion > new Date() && duracionMinutos >= 90) {

                    elemento.append(this.crearAccionesProgramacion());
                }

                break;
        }

        // ==================================================
        // PRESENTACIÓN DE BLOQUES DE CORTA DURACIÓN
        // ==================================================

        if (duracionMinutos < 90 && bloque.tipo !== "cerrado") {

            elemento.addClass("pc-compact");

            if (duracionMinutos < 35) {
                elemento.addClass("pc-compact-minimo");
            }
            elemento.attr({ "tabindex": "0", "aria-label": elemento.text().trim(), role: "button" });

            // Mostrar información al pasar el cursor.
            elemento.on("mouseenter focus", () => {

                this.mostrarPopoverProgramacion(elemento, bloque);
            });

            // Ocultar información al retirar el cursor o el foco.
            elemento.on("mouseleave blur", () => {

                this.ocultarPopoverProgramacion();
            });

            // Permitir editar mediante clic en el bloque compacto.
            elemento.on("click", () => {

                if (this.arrastrePlaylist || this.ajusteProgramacion || this.navegando)
                    return;

                if (bloque.tipo === "programado") {

                    const finProgramacion = this.convertirFecha(bloque.programacion.fecha_fin);

                    if (finProgramacion > new Date()) {

                        this.ocultarPopoverProgramacion();
                        this.principal.editor.abrirEditarProgramacion(bloque.programacion.id_programacion, elemento[0]);

                        return;
                    }
                }

                this.mostrarPopoverProgramacion(elemento, bloque);
            });

            // Permitir interacción mediante teclado.
            elemento.on("keydown", (event) => {

                if (event.key === "Escape") {

                    this.ocultarPopoverProgramacion();
                }

                if (event.key === "Enter" || event.key === " ") {

                    event.preventDefault();
                    elemento.trigger("click");
                }
            });
        }

        if (bloque.tipo === "programado" && this.convertirFecha(bloque.programacion.fecha_fin) > new Date()) {
            elemento.addClass("pc-ajustable");
            if (duracionMinutos >= 35) {
                elemento.append($("<span>", { class: "pc-ajuste-borde pc-ajuste-inicio", "data-ajuste": "inicio", title: "Cambiar inicio" }));
                elemento.append($("<span>", { class: "pc-ajuste-borde pc-ajuste-fin", "data-ajuste": "fin", title: "Cambiar fin" }));
            }
        }

        return elemento;
    }

    /**
    * Muestra la información de un bloque compacto.
    *
    * @param {jQuery} elemento Bloque del calendario.
    * @param {Object} bloque Información del intervalo.
    */
    mostrarPopoverProgramacion(elemento, bloque) {

        if (this.arrastrePlaylist || this.navegando || this.principal.editor.guardando || $("#modalProgramacion").hasClass("show"))
            return;

        this.ocultarPopoverProgramacion();

        const esPredeterminada = bloque.tipo === "predeterminado";

        const nombre = esPredeterminada ? this.principal.configuracion.playlist_predeterminada : bloque.programacion.playlist;
        const inicio = this.minutosAHora(bloque.inicio);
        const fin = this.minutosAHora(bloque.fin);
        const duracion = bloque.fin - bloque.inicio;

        const contenido = $("<div>").append(

            $("<div>", { class: "fw-semibold mb-2", text: nombre }),
            $("<div>", { class: "small text-secondary", text: `Horario: ${inicio} – ${fin}` }),
            $("<div>", { class: "small text-secondary", text: `Duración: ${duracion} minutos` })
        );

        if (esPredeterminada) {

            contenido.append($("<div>", { class: "small text-warning mt-2", text: "Playlist predeterminada" }));
        }

        this.popoverProgramacion = new bootstrap.Popover(
            elemento[0],
            {
                container: "body",
                placement: "auto",
                trigger: "manual",
                html: true,
                animation: false,
                content: contenido[0]
            }
        );

        this.popoverProgramacion.show();
    }

    /**
     * Elimina el Popover activo y libera sus recursos.
     */
    ocultarPopoverProgramacion() {

        if (this.popoverProgramacion) {

            this.popoverProgramacion.dispose();
            this.popoverProgramacion = null;
        }
    }

    // ======================================================
    // FUNCIONES AUXILIARES
    // ======================================================

    /**
    * Convierte una hora HH:mm:ss a minutos.
    */
    horaAMinutos(hora) {

        const valor = this.principal.formatearHora(hora);
        const [horas, minutos] = valor.split(":").map(Number);

        if (horas < 0 || horas > 23 ||
            minutos < 0 || minutos > 59) {

            throw new Error(`Horario no válido: ${hora}`);
        }

        return horas * 60 + minutos;
    }

    /**
    * Convierte minutos a formato HH:mm.
    */
    minutosAHora(minutos) {

        const horas = Math.floor(minutos / 60) % 24;
        const restantes = minutos % 60;

        return `${String(horas).padStart(2, "0")}:` + `${String(restantes).padStart(2, "0")}`;
    }

    /**
    * Convierte las fechas recibidas desde ASP.NET MVC.
    */
    convertirFecha(valor) {

        const coincidencia = typeof valor === "string" ? valor.match(/^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/) : null;
        const fecha = coincidencia ? new Date(Number(coincidencia[1])) : new Date(valor);

        if (Number.isNaN(fecha.getTime())) {

            throw new Error(`Fecha de programación no válida: ${valor}`);
        }

        return fecha;
    }

    /**
    * Agrupa las programaciones por cada fecha que abarcan
    * dentro del período consultado.
    *
    * @returns {Map} Cantidad de programaciones por fecha.
    */
    agruparProgramacionesPorFecha() {

        const cantidades = new Map();
        const periodo = this.principal.obtenerPeriodoActual();
        const inicioPeriodo = new Date(`${periodo.fechaInicio}T00:00:00`);
        const finPeriodo = new Date(`${periodo.fechaFin}T00:00:00`);

        this.principal.programaciones.forEach(programacion => {

            const inicio = this.convertirFecha(programacion.fecha_inicio);
            const fin = this.convertirFecha(programacion.fecha_fin);
            const inicioLimitado = new Date(Math.max(inicio.getTime(), inicioPeriodo.getTime()));
            const finLimitado = new Date(Math.min(fin.getTime(), finPeriodo.getTime()));

            if (inicioLimitado >= finLimitado)
                return;

            const fecha = new Date(inicioLimitado.getFullYear(), inicioLimitado.getMonth(), inicioLimitado.getDate());

            while (fecha < finLimitado) {
                const clave = this.principal.formatearFecha(fecha);
                cantidades.set(clave, (cantidades.get(clave) || 0) + 1);
                fecha.setDate(fecha.getDate() + 1);
            }
        });

        return cantidades;
    }

    // ======================================================
    // POSICIONAMIENTO DEL CALENDARIO
    // ======================================================

    /**
    * Posiciona el calendario una hora antes de la apertura,
    * conservando disponibles las 24 horas del día.
    *
    * @param {number} apertura Hora de apertura en minutos.
    */
    posicionarHorarioOperativo(apertura) {

        if (this.frameDesplazamiento !== null) {

            cancelAnimationFrame(this.frameDesplazamiento);
        }

        this.frameDesplazamiento = requestAnimationFrame(() => {

            this.frameDesplazamiento = null;

            const contenedor = $("#calendarioDiario");
            const pista = $("#bloquesCalendarioDiario");

            if (!contenedor.length || !pista.length)
                return;

            const alturaHora = pista.height() / 24;

            if (alturaHora <= 0)
                return;

            const minutoInicial = Math.max(0, apertura - 60);

            const posicion = (minutoInicial / 60) * alturaHora;

            contenedor.scrollTop(posicion);
        });

    }

    // ======================================================
    // INDICADOR DE HORA ACTUAL
    // ======================================================

    /**
    * Inicializa el indicador de hora actual y programa
    * su actualización cada minuto.
    */
    iniciarIndicadorHoraActual() {

        this.detenerIndicadorHoraActual();

        const hoy = new Date();

        if (this.principal.vistaActual !== "dia" || this.principal.fechaSeleccionada.toDateString() !== hoy.toDateString()) {

            return;
        }

        this.actualizarIndicadorHoraActual();

        this.temporizadorHoraActual = setInterval(() => {
            this.actualizarIndicadorHoraActual();
        }, 60000);
    }

    /**
    * Actualiza la posición y la etiqueta del indicador
    * de acuerdo con la hora local actual.
    */
    actualizarIndicadorHoraActual() {

        const ahora = new Date();

        if (this.principal.vistaActual !== "dia" || this.principal.fechaSeleccionada.toDateString() !== ahora.toDateString()) {

            this.detenerIndicadorHoraActual();
            return;
        }

        const contenedor = $("#bloquesCalendarioDiario");

        if (!contenedor.length)
            return;

        const minutos = ahora.getHours() * 60 + ahora.getMinutes();

        let indicador = $("#indicadorHoraActual");

        if (!indicador.length) {

            indicador = $("<div>", { id: "indicadorHoraActual", class: "pc-current-time" });
            indicador.append($("<span>", { class: "pc-current-time-label" }));
            contenedor.append(indicador);
        }

        indicador[0].style.setProperty("--pc-current-position", `${(minutos / 1440) * 100}%`);
        indicador.find(".pc-current-time-label").text(this.minutosAHora(minutos));
    }

    /**
    * Libera el temporizador y elimina el indicador
    * cuando deja de ser necesario.
    */
    detenerIndicadorHoraActual() {

        this.ocultarPopoverProgramacion();

        if (this.temporizadorHoraActual !== null) {

            clearInterval(this.temporizadorHoraActual);
            this.temporizadorHoraActual = null;
        }

        $("#indicadorHoraActual").remove();
    }

    // ======================================================
    // NAVEGACIÓN DEL CALENDARIO
    // ======================================================

    /**
    * Registra los eventos de navegación del calendario,
    * evitando duplicar manejadores.
    */
    inicializarEventosNavegacion() {

        $("#btnPeriodoAnterior").off("click.calendario").on("click.calendario", async () => {
            await this.navegarPeriodo(-1);
        });

        $("#btnPeriodoSiguiente").off("click.calendario").on("click.calendario", async () => {
            await this.navegarPeriodo(1);
        });

        $("#btnCalendarioHoy").off("click.calendario").on("click.calendario", async () => {
            await this.irAlDiaActual();
        });
    }

    /**
    * Desplaza la fecha seleccionada al período anterior
    * o siguiente, según la vista actual.
    *
    * @param {number} direccion -1 anterior, 1 siguiente.
    */
    async navegarPeriodo(direccion) {

        if (this.navegando || ![-1, 1].includes(direccion)) {

            return;
        }

        const fecha = this.principal.fechaSeleccionada;

        let nuevaFecha;

        switch (this.principal.vistaActual) {

            case "dia":

                nuevaFecha = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + direccion);
                break;

            case "mes":

                nuevaFecha = new Date(fecha.getFullYear(), fecha.getMonth() + direccion, 1);
                break;

            case "anio":

                nuevaFecha = new Date(fecha.getFullYear() + direccion, 0, 1);
                break;

            default:

                return;
        }

        await this.cambiarPeriodo(nuevaFecha);
    }

    /**
    * Regresa al período correspondiente a la fecha actual.
    */
    async irAlDiaActual() {

        if (this.navegando || this.esPeriodoActual()) {

            return;
        }

        await this.cambiarPeriodo(new Date());
    }

    /**
    * Actualiza el período y la vista del calendario,
    * consultando las programaciones y los KPI correspondientes.
    *
    * @param {Date} nuevaFecha Fecha seleccionada.
    * @param {string} nuevaVista Vista solicitada.
    */
    async cambiarPeriodo(nuevaFecha, nuevaVista = this.principal.vistaActual) {

        if (this.navegando || this.ajusteProgramacion || this.principal.editor.guardando)
            return;

        if (!(nuevaFecha instanceof Date) || Number.isNaN(nuevaFecha.getTime())) {

            Alerts.error("La fecha seleccionada no es válida.");
            return;
        }

        if (!["dia", "mes", "anio"].includes(nuevaVista))
            return;

        const fechaAnterior = this.principal.fechaSeleccionada;
        const vistaAnterior = this.principal.vistaActual;
        const programacionesAnteriores = this.principal.programaciones;

        this.navegando = true;

        this.actualizarControlesNavegacion();

        Loading();

        try {

            this.principal.fechaSeleccionada = nuevaFecha;
            this.principal.vistaActual = nuevaVista;

            await this.cargarProgramaciones();
            await this.principal.cargarKPICalendario();

            this.activarVistaCalendario(nuevaVista);
            this.renderizarVistaActual();

        } catch (error) {

            this.principal.fechaSeleccionada = fechaAnterior;
            this.principal.vistaActual = vistaAnterior;
            this.principal.programaciones = programacionesAnteriores;

            try {

                this.activarVistaCalendario(vistaAnterior);
                this.renderizarVistaActual();

                await this.principal.cargarKPICalendario();

            } catch (errorRecuperacion) {

                console.error(
                    "Error al recuperar el período anterior:",
                    errorRecuperacion
                );
            }

            Alerts.error(
                this.principal.limpiarMensajeError(
                    this.principal.obtenerMensajeError(error)
                )
            );

        } finally {

            this.navegando = false;

            this.actualizarControlesNavegacion();

            StopLoading();
        }
    }

    /**
    * Renderiza el calendario según la vista seleccionada.
    */
    renderizarVistaActual() {

        this.detenerIndicadorHoraActual();

        switch (this.principal.vistaActual) {

            case "dia":

                this.renderizarCalendarioDiario();
                break;

            case "mes":

                this.renderizarCalendarioMensual();
                break;

            case "anio":

                this.renderizarCalendarioAnual();
                break;
        }
    }


    /**
    * Determina si el período seleccionado corresponde
    * al día, mes o año actual.
    *
    * @returns {boolean}
    */
    esPeriodoActual() {

        const fecha = this.principal.fechaSeleccionada;
        const hoy = new Date();

        switch (this.principal.vistaActual) {

            case "dia":

                return fecha.toDateString() === hoy.toDateString();

            case "mes":

                return fecha.getFullYear() === hoy.getFullYear() && fecha.getMonth() === hoy.getMonth();

            case "anio":

                return fecha.getFullYear() === hoy.getFullYear();

            default:

                return false;
        }
    }

    /**
     * Registra los eventos de cambio de vista del calendario.
     */
    inicializarEventosVistas() {

        const vistas = {
            tabCalendarioDia: "dia",
            tabCalendarioMes: "mes",
            tabCalendarioAnio: "anio"
        };

        $("#tabCalendarioDia, #tabCalendarioMes, #tabCalendarioAnio").off("show.bs.tab.calendario").on("show.bs.tab.calendario", async (event) => {

            const vista = vistas[event.target.id];

            if (vista === this.principal.vistaActual)
                return;

            event.preventDefault();

            if (this.navegando || !vista)
                return;

            await this.cambiarPeriodo(
                this.principal.fechaSeleccionada,
                vista
            );
        });
    }

    /**
    * Activa la pestaña correspondiente a la vista solicitada.
    *
    * @param {string} vista Vista del calendario.
    */
    activarVistaCalendario(vista) {

        const pestañas = {
            dia: "tabCalendarioDia",
            mes: "tabCalendarioMes",
            anio: "tabCalendarioAnio"
        };

        const elemento = document.getElementById(
            pestañas[vista]
        );

        if (elemento) {

            bootstrap.Tab.getOrCreateInstance(elemento).show();
        }
    }

    // ======================================================
    // CALENDARIO MENSUAL
    // ======================================================

    /**
    * Genera dinámicamente la cuadrícula mensual,
    * incluyendo los indicadores de programación.
    */
    renderizarCalendarioMensual() {

        const contenedor = $("#calendarioMensual");
        const fecha = this.principal.fechaSeleccionada;
        const anio = fecha.getFullYear();
        const mes = fecha.getMonth();
        const primerDia = new Date(anio, mes, 1);
        const totalDias = new Date(anio, mes + 1, 0).getDate();

        // La semana comienza en lunes.
        const espaciosIniciales = (primerDia.getDay() + 6) % 7;

        const diasSemana = [
            "Lun", "Mar", "Mié", "Jue",
            "Vie", "Sáb", "Dom"
        ];

        const cantidades = this.agruparProgramacionesPorFecha();
        const fragmento = document.createDocumentFragment();

        // Encabezados de los días de la semana.
        diasSemana.forEach(dia => {

            fragmento.appendChild($("<div>", { class: "pc-weekday", text: dia })[0]);
        });

        // Espacios anteriores al primer día del mes.
        for (let i = 0; i < espaciosIniciales; i++) {

            fragmento.appendChild($("<div>", { class: "pc-date pc-empty" })[0]);
        }

        // Generar los días correspondientes al mes.
        for (let dia = 1; dia <= totalDias; dia++) {

            const fechaDia = new Date(anio, mes, dia);
            const clave = this.principal.formatearFecha(fechaDia);
            const cantidad = cantidades.get(clave) || 0;

            fragmento.appendChild(this.crearCeldaMensual(fechaDia, cantidad)[0]);
        }

        // Completar la última semana.
        const espaciosFinales = (7 - ((espaciosIniciales + totalDias) % 7)) % 7;

        for (let i = 0; i < espaciosFinales; i++) {

            fragmento.appendChild($("<div>", { class: "pc-date pc-empty" })[0]);
        }

        contenedor.empty().append(fragmento);

        // Actualizar los encabezados del período.
        const titulo = fecha.toLocaleDateString("es-MX", {
            month: "long",
            year: "numeric"
        });

        const tituloFormateado = titulo.charAt(0).toUpperCase() + titulo.slice(1);

        $("#tituloPeriodoCalendario").text(tituloFormateado);
        $("#vistaCalendarioMes > h6").text(tituloFormateado);
    }

    /**
    * Construye una celda del calendario mensual.
    *
    * @param {Date} fecha Fecha correspondiente a la celda.
    * @param {number} cantidad Cantidad de programaciones.
    * @returns {jQuery} Celda del calendario.
    */
    crearCeldaMensual(fecha, cantidad) {

        const clave = this.principal.formatearFecha(fecha);

        const celda = $("<div>", { class: "pc-date", "data-fecha": clave, role: "button", tabindex: 0, "aria-label": clave }).text(fecha.getDate());

        if (fecha.toDateString() === new Date().toDateString()) {

            celda.addClass("pc-today");
        }

        if (cantidad > 0) {

            const etiqueta = cantidad === 1 ? "programación" : "programaciones";
            const indicador = $("<small>", { class: "pc-month-event", title: `${cantidad} ${etiqueta}`, "aria-label": `${cantidad} ${etiqueta}` });

            indicador.text(cantidad);

            indicador.append(
                $("<span>", { class: "pc-month-label", text: ` ${etiqueta}` }),
                $("<span>", { class: "pc-month-short", "aria-hidden": "true", text: " prog." })
            );

            celda.append(indicador);

        } else if (this.principal.configuracion.id_playlist_predeterminada) {

            const indicador = $("<small>", { class: "pc-month-default", title: "Playlist predeterminada", "aria-label": "Playlist predeterminada" });

            indicador.append(
                $("<span>", { class: "pc-month-label", text: "Predeterminada" }),
                $("<span>", { class: "pc-month-short", "aria-hidden": "true", text: "Predet." }),
                $("<span>", { class: "pc-dot", "aria-hidden": "true" })
            );

            celda.append(indicador);
        }

        return celda;
    }

    /**
    * Registra los eventos de selección de fechas
    * mediante clic o teclado.
    */
    inicializarEventosCalendarioMensual() {

        $("#calendarioMensual").off("click.calendario keydown.calendario").on("click.calendario keydown.calendario", ".pc-date[data-fecha]", async (event) => {

            if (event.type === "keydown") {
                if (!["Enter", " "].includes(event.key))
                    return;
                event.preventDefault();
            }

            if (this.navegando)
                return;

            const fecha = $(event.currentTarget).attr("data-fecha");
            await this.seleccionarDiaCalendario(fecha);
        });
    }

    /**
     * Abre la vista diaria correspondiente a la fecha
     * seleccionada en el calendario mensual.
     *
     * @param {string} fecha Fecha en formato yyyy-MM-dd.
     */
    async seleccionarDiaCalendario(fecha) {

        if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha))
            return;

        const nuevaFecha = new Date(`${fecha}T00:00:00`);
        if (Number.isNaN(nuevaFecha.getTime()) || this.principal.formatearFecha(nuevaFecha) !== fecha) {
            return;
        }
        await this.cambiarPeriodo(nuevaFecha, "dia");
    }

    /**
    * Actualiza el estado de los controles de navegación
    * según el período seleccionado y las consultas en curso.
    */
    actualizarControlesNavegacion() {

        $("#btnPeriodoAnterior, #btnPeriodoSiguiente").prop("disabled", this.navegando);
        $("#btnCalendarioHoy").prop("disabled", this.navegando || this.esPeriodoActual());
        $("#tabCalendarioDia, #tabCalendarioMes, #tabCalendarioAnio").prop("disabled", this.navegando);
    }

    // ======================================================
    // CALENDARIO ANUAL
    // ======================================================

    /**
    * Genera dinámicamente los doce meses del año seleccionado,
    * utilizando las programaciones previamente consultadas.
    */
    renderizarCalendarioAnual() {

        const contenedor = $("#calendarioAnual");
        const anio = this.principal.fechaSeleccionada.getFullYear();
        const cantidades = this.agruparProgramacionesPorFecha();
        const hoy = this.principal.formatearFecha(new Date());
        const fragmento = document.createDocumentFragment();

        for (let mes = 0; mes < 12; mes++) {

            const calendarioMes = this.crearMesAnual(anio, mes, cantidades, hoy);
            fragmento.appendChild(calendarioMes[0]);
        }

        contenedor.empty().append(fragmento);
        contenedor.scrollTop(0);

        // Actualizar los encabezados del período.
        $("#tituloPeriodoCalendario").text(anio);
        $("#vistaCalendarioAnio > h6").text(anio);
    }

    /**
    * Construye un calendario compacto correspondiente
    * a uno de los meses del año seleccionado.
    *
    * @param {number} anio Año del calendario.
    * @param {number} mes Índice del mes, de 0 a 11.
    * @param {Map} cantidades Programaciones agrupadas por fecha.
    * @param {string} hoy Fecha actual en formato yyyy-MM-dd.
    * @returns {jQuery} Contenedor del calendario mensual.
    */
    crearMesAnual(anio, mes, cantidades, hoy) {

        const primerDia = new Date(anio, mes, 1);
        const totalDias = new Date(anio, mes + 1, 0).getDate();
        const espaciosIniciales = (primerDia.getDay() + 6) % 7;
        const nombreMes = primerDia.toLocaleDateString("es-MX", { month: "long" });
        const tituloMes = nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1);
        const claveMes = this.principal.formatearFecha(primerDia);
        const columna = $("<div>", { class: "col-12 col-sm-6 col-lg-4 col-xxl-3" });
        const tarjeta = $("<section>", { class: "pc-mini-month", "data-fecha-mes": claveMes, role: "button", tabindex: 0, title: `Consultar ${tituloMes} de ${anio}`, "aria-label": `Consultar ${tituloMes} de ${anio}` });
        const encabezado = $("<h6>").text(tituloMes);
        const calendario = $("<div>", { class: "pc-month pc-mini" });
        const diasSemana = ["L", "M", "M", "J", "V", "S", "D"];

        // Encabezados de los días de la semana.
        diasSemana.forEach(dia => {
            calendario.append($("<div>", { class: "pc-weekday", text: dia }));
        });

        // Espacios anteriores al primer día del mes.
        for (let i = 0; i < espaciosIniciales; i++) {

            calendario.append($("<div>", { class: "pc-date pc-empty" }));
        }

        // Generar los días del mes.
        for (let dia = 1; dia <= totalDias; dia++) {

            const fecha = new Date(anio, mes, dia);
            const clave = this.principal.formatearFecha(fecha);
            const cantidad = cantidades.get(clave) || 0;
            calendario.append(this.crearCeldaAnual(fecha, cantidad, hoy));
        }

        // Completar la última semana del mes.
        const espaciosFinales = (7 - ((espaciosIniciales + totalDias) % 7)) % 7;

        for (let i = 0; i < espaciosFinales; i++) {

            calendario.append($("<div>", { class: "pc-date pc-empty" }));
        }

        tarjeta.append(encabezado, calendario);
        columna.append(tarjeta);
        return columna;
    }

    /**
    * Construye una celda compacta de la vista anual,
    * identificando su estado de programación.
    *
    * @param {Date} fecha Fecha correspondiente al día.
    * @param {number} cantidad Cantidad de programaciones.
    * @param {string} hoy Fecha actual en formato yyyy-MM-dd.
    * @returns {jQuery} Celda del calendario anual.
    */
    crearCeldaAnual(fecha, cantidad, hoy) {

        const clave = this.principal.formatearFecha(fecha);
        const celda = $("<div>", { class: "pc-date", text: fecha.getDate() });
        const fechaTexto = fecha.toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" });

        if (clave === hoy) {

            celda.addClass("pc-today");
            celda.attr("aria-current", "date");
        }

        let descripcion = fechaTexto;

        if (cantidad > 0) {

            const etiqueta = cantidad === 1 ? "programación" : "programaciones";
            descripcion += ` · ${cantidad} ${etiqueta}`;

            celda.append($("<span>", { class: "pc-dot pc-dot-event", "aria-hidden": "true" }));

        } else if (
            this.principal.configuracion.id_playlist_predeterminada
        ) {

            descripcion += " · Playlist predeterminada";
            celda.append($("<span>", { class: "pc-dot", "aria-hidden": "true" }));

        } else {

            descripcion += " · Sin programación";
        }

        celda.attr({ title: descripcion, "aria-label": descripcion });
        return celda;
    }

    /**
    * Registra los eventos de selección de meses
    * mediante clic o teclado.
    */
    inicializarEventosCalendarioAnual() {

        $("#calendarioAnual").off("click.calendario keydown.calendario").on("click.calendario keydown.calendario", ".pc-mini-month[data-fecha-mes]", async (event) => {

            if (event.type === "keydown") {

                if (!["Enter", " "].includes(event.key))
                    return;

                event.preventDefault();
            }

            if (this.navegando)
                return;

            const fecha = $(event.currentTarget)
                .attr("data-fecha-mes");

            await this.seleccionarMesCalendario(fecha);
        });
    }

    /**
     * Abre la vista mensual correspondiente al mes
     * seleccionado en el calendario anual.
     *
     * @param {string} fecha Fecha en formato yyyy-MM-dd.
     */
    async seleccionarMesCalendario(fecha) {

        if (!/^\d{4}-\d{2}-01$/.test(fecha))
            return;

        const nuevaFecha = new Date(`${fecha}T00:00:00`);
        if (Number.isNaN(nuevaFecha.getTime()) || this.principal.formatearFecha(nuevaFecha) !== fecha) {
            return;
        }

        await this.cambiarPeriodo(nuevaFecha, "mes");
    }

    /**
    * Construye los botones de acción de una programación.
    *
    * @returns {jQuery} Contenedor de acciones.
    */
    crearAccionesProgramacion() {

        const acciones = $("<div>", { class: "d-flex align-items-center gap-1 flex-shrink-0" });

        const btnEditar = $("<button>", { type: "button", class: "pc-icon", "data-accion": "editar", "aria-label": "Editar programación", title: "Editar programación" }).append(
            $("<i>", { class: "fa-solid fa-pen-to-square" })
        );

        const btnEliminar = $("<button>", { type: "button", class: "pc-icon pc-danger", "data-accion": "eliminar", "aria-label": "Eliminar programación", title: "Eliminar programación" }).append(
            $("<i>", { class: "fa-solid fa-trash" })
        );

        acciones.append(btnEditar, btnEliminar);

        return acciones;
    }

    // ======================================================
    // ARRASTRE DE PLAYLISTS - DRAG & DROP
    // ======================================================

    /**
    * Registra los eventos de arrastre de playlists
    * y recepción en el calendario diario.
    */
    inicializarEventosArrastre() {

        const playlists = $("#playlistsProgramacion");
        const calendario = $("#bloquesCalendarioDiario");

        playlists.off("dragstart.arrastre", ".pc-playlist").on("dragstart.arrastre", ".pc-playlist", (event) => { this.iniciarArrastrePlaylist(event); });
        playlists.off("dragend.arrastre", ".pc-playlist").on("dragend.arrastre", ".pc-playlist", () => { this.finalizarArrastrePlaylist(); });
        calendario.off("dragover.arrastre").on("dragover.arrastre", (event) => { this.procesarArrastreCalendario(event); });
        calendario.off("dragleave.arrastre").on("dragleave.arrastre", (event) => {

            const destino = event.relatedTarget;

            if (!destino || !event.currentTarget.contains(destino)) {

                this.detenerAutoScrollArrastre();
                this.ocultarIndicadorArrastre();
            }
        });
        calendario.off("drop.arrastre").on("drop.arrastre", (event) => {

            this.recibirPlaylistCalendario(event);
        });
    }

    /**
    * Inicializa el arrastre de una playlist disponible.
    *
    * @param {Object} event Evento de arrastre.
    */
    iniciarArrastrePlaylist(event) {

        this.ocultarPopoverProgramacion();

        this.finalizarArrastrePlaylist();

        if (this.navegando || this.principal.editor.guardando || this.principal.vistaActual !== "dia") {

            event.preventDefault();
            return;
        }

        const fechaSeleccionada = this.principal.formatearFecha(this.principal.fechaSeleccionada);
        const hoy = this.principal.formatearFecha(new Date());

        if (fechaSeleccionada < hoy) {

            event.preventDefault();
            Alerts.warning("No se pueden registrar programaciones en fechas pasadas.");
            return;
        }

        const elemento = event.currentTarget;
        const idPlaylist = Number($(elemento).attr("data-id-playlist"));
        const playlist = this.principal.playlists.find(item => Number(item.id_playlist) === idPlaylist);

        if (!playlist || !(Number(playlist.cantidad_videos) > 0)) {

            event.preventDefault();
            return;
        }

        const transferencia = event.originalEvent.dataTransfer;

        if (!transferencia) {

            event.preventDefault();
            return;
        }

        this.arrastrePlaylist = {
            idPlaylist: idPlaylist,
            elemento: elemento
        };

        transferencia.effectAllowed = "copy";

        transferencia.setData(
            "text/plain",
            String(idPlaylist)
        );

        $(elemento).addClass("pc-playlist-arrastrando");
    }

    /**
    * Calcula la hora correspondiente a la posición
    * vertical del cursor dentro del calendario.
    *
    * @param {number} posicionY Posición vertical del cursor.
    * @returns {number|null} Minutos ajustados a intervalos de 15 minutos.
    */
    obtenerMinutosArrastre(posicionY) {

        const pista = document.getElementById("bloquesCalendarioDiario");

        if (!pista || pista.clientHeight <= 0)
            return null;

        const rectangulo = pista.getBoundingClientRect();

        const posicionRelativa = posicionY - rectangulo.top - pista.clientTop;

        if (posicionRelativa < 0 || posicionRelativa >= pista.clientHeight) {

            return null;
        }

        const minutos = (posicionRelativa / pista.clientHeight) * 1440;

        return Math.floor(minutos / 15) * 15;
    }

    /**
    * Valida la disponibilidad del intervalo inicial
    * de 15 minutos seleccionado mediante arrastre.
    *
    * @param {number} minutos Minutos desde medianoche.
    * @returns {boolean} Disponibilidad del destino.
    */
    validarDestinoArrastre(minutos) {

        if (!Number.isInteger(minutos) || minutos < 0 || minutos >= 1440 || this.navegando || this.principal.editor.guardando || this.principal.vistaActual !== "dia" || !this.principal.configuracion) {

            return false;
        }

        const fecha = this.principal.fechaSeleccionada;

        const inicio = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), 0, minutos, 0);
        const fin = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), 0, minutos + 15, 0);
        const hoy = this.principal.formatearFecha(new Date());

        if (this.principal.formatearFecha(inicio) < hoy ||
            fin <= new Date()) {

            return false;
        }

        const intervalo = { inicio, fin };

        // Reutilizar la validación del horario operativo.
        if (!this.principal.editor.validarHorarioOperativo(intervalo)) {

            return false;
        }

        // Verificar que no existan programaciones en el destino.
        const existeConflicto = this.principal.programaciones.some(
            programacion => {

                const inicioProgramacion = this.convertirFecha(programacion.fecha_inicio);
                const finProgramacion = this.convertirFecha(programacion.fecha_fin);

                return inicio < finProgramacion &&
                    fin > inicioProgramacion;
            }
        );

        return !existeConflicto;
    }

    /**
    * Procesa el movimiento de una playlist sobre el calendario
    * y activa el desplazamiento automático cuando corresponde.
    *
    * @param {Object} event Evento de arrastre.
    */
    procesarArrastreCalendario(event) {

        if (!this.arrastrePlaylist)
            return;

        event.preventDefault();

        this.posicionCursorArrastre = event.originalEvent.clientY;
        const minutos = this.obtenerMinutosArrastre(this.posicionCursorArrastre);
        const transferencia = event.originalEvent.dataTransfer;
        const permitido = minutos !== null && this.validarDestinoArrastre(minutos);
        transferencia.dropEffect = permitido ? "copy" : "none";

        if (minutos !== null) {

            this.mostrarIndicadorArrastre(minutos, permitido);

        } else {

            this.ocultarIndicadorArrastre();
        }

        this.iniciarAutoScrollArrastre();
    }

    /**
     * Muestra el indicador del horario seleccionado.
     *
     * @param {number} minutos Hora de destino en minutos.
     * @param {boolean} permitido Disponibilidad del destino.
     */
    mostrarIndicadorArrastre(minutos, permitido) {

        let indicador = $("#indicadorArrastrePlaylist");

        if (!indicador.length) {

            indicador = $("<div>", { id: "indicadorArrastrePlaylist", class: "pc-drop-indicator" });
            indicador.append($("<span>", { class: "pc-drop-label" }));

            $("#bloquesCalendarioDiario").append(indicador);
        }

        indicador[0].style.setProperty("--pc-drop-start", minutos / 60);
        indicador.toggleClass("pc-drop-invalid", !permitido);
        indicador.find(".pc-drop-label").text(permitido ? `${this.minutosAHora(minutos)} · Programar aquí` : `${this.minutosAHora(minutos)} · No disponible`);
    }

    /**
     * Elimina el indicador visual del calendario.
     */
    ocultarIndicadorArrastre() {

        $("#indicadorArrastrePlaylist").remove();
    }

    /**
    * Recibe la playlist y abre el editor con la fecha
    * y hora inicial seleccionadas.
    *
    * @param {Object} event Evento de recepción.
    */
    recibirPlaylistCalendario(event) {

        if (!this.arrastrePlaylist)
            return;

        event.preventDefault();
        const arrastre = this.arrastrePlaylist;
        const minutos = this.obtenerMinutosArrastre(event.originalEvent.clientY);
        const permitido = minutos !== null && this.validarDestinoArrastre(minutos);
        this.finalizarArrastrePlaylist();

        if (!permitido)
            return;

        this.principal.editor.abrirNuevaProgramacion(arrastre.idPlaylist, arrastre.elemento, this.minutosAHora(minutos));
    }

    /**
    * Finaliza el arrastre y libera los recursos,
    * referencias e indicadores temporales.
    */
    finalizarArrastrePlaylist() {

        this.detenerAutoScrollArrastre();

        if (this.arrastrePlaylist?.elemento) {

            $(this.arrastrePlaylist.elemento).removeClass("pc-playlist-arrastrando");
        }

        this.arrastrePlaylist = null;
        this.ocultarIndicadorArrastre();
    }

    /**
    * Inicia un único ciclo de desplazamiento automático
    * durante el arrastre de una playlist.
    */
    iniciarAutoScrollArrastre() {

        if (this.frameAutoScroll !== null || !this.arrastrePlaylist) {

            return;
        }

        this.frameAutoScroll = requestAnimationFrame(() => {

            this.ejecutarAutoScrollArrastre();
        });
    }

    /**
 * Gestiona el desplazamiento automático del calendario
 * y de la página principal durante el arrastre.
 */
    ejecutarAutoScrollArrastre() {

        this.frameAutoScroll = null;

        if (!this.arrastrePlaylist || this.posicionCursorArrastre === null || this.navegando || this.principal.vistaActual !== "dia") {

            return;
        }

        const calendario = document.getElementById("calendarioDiario");
        const principal = this.obtenerContenedorScrollPrincipal();

        if (!calendario || !principal)
            return;

        const cursorY = this.posicionCursorArrastre;
        const rectangulo = calendario.getBoundingClientRect();
        const encabezado = document.querySelector(".header-desktop");
        const superiorPantalla = encabezado ? Math.max(0, encabezado.getBoundingClientRect().bottom) : 0;
        const inferiorPantalla = window.innerHeight;
        let huboDesplazamiento = false;

        // Desplazamiento interno del calendario.
        const velocidadCalendario = this.calcularVelocidadAutoScroll(cursorY, Math.max(rectangulo.top, superiorPantalla), Math.min(rectangulo.bottom, inferiorPantalla));

        if (velocidadCalendario !== 0) {

            const anterior = calendario.scrollTop;
            calendario.scrollTop += velocidadCalendario;
            huboDesplazamiento = calendario.scrollTop !== anterior;
        }

        // Desplazamiento de la página principal.
        const esDocumento = principal === document.scrollingElement;
        const rectanguloPrincipal = principal.getBoundingClientRect();

        const velocidadPrincipal = this.calcularVelocidadAutoScroll(cursorY, esDocumento ? superiorPantalla : Math.max(rectanguloPrincipal.top, superiorPantalla), esDocumento ? inferiorPantalla : Math.min(rectanguloPrincipal.bottom, inferiorPantalla));

        if (velocidadPrincipal !== 0) {

            const anterior = principal.scrollTop;
            principal.scrollTop += velocidadPrincipal;

            if (principal.scrollTop !== anterior) {

                huboDesplazamiento = true;
            }
        }

        if (!huboDesplazamiento)
            return;

        const minutos = this.obtenerMinutosArrastre(cursorY);

        if (minutos !== null) {

            this.mostrarIndicadorArrastre(minutos, this.validarDestinoArrastre(minutos));

        } else {

            this.ocultarIndicadorArrastre();
        }

        this.iniciarAutoScrollArrastre();
    }

    /**
     * Identifica el contenedor desplazable de la página.
     *
     * @returns {HTMLElement} Contenedor principal.
     */
    obtenerContenedorScrollPrincipal() {

        const calendario = document.getElementById("calendarioDiario");
        let elemento = calendario?.parentElement;

        while (elemento && elemento !== document.body && elemento !== document.documentElement) {

            const estilo = window.getComputedStyle(elemento);

            if (/auto|scroll/.test(estilo.overflowY) && elemento.scrollHeight > elemento.clientHeight) {

                return elemento;
            }

            elemento = elemento.parentElement;
        }

        return document.scrollingElement;
    }

    /**
     * Calcula la velocidad de desplazamiento.
     *
     * @param {number} cursorY Posición del cursor.
     * @param {number} superior Límite superior.
     * @param {number} inferior Límite inferior.
     * @returns {number} Desplazamiento en píxeles.
     */
    calcularVelocidadAutoScroll(cursorY, superior, inferior) {

        const zona = 60;
        const velocidadMaxima = 8;

        if (cursorY < superior || cursorY > inferior)
            return 0;

        if (cursorY < superior + zona) {

            return -Math.ceil(velocidadMaxima * (superior + zona - cursorY) / zona);
        }

        if (cursorY > inferior - zona) {

            return Math.ceil(velocidadMaxima * (cursorY - inferior + zona) / zona);
        }

        return 0;
    }

    /**
    * Cancela el desplazamiento automático y libera
    * las referencias temporales del cursor.
    */
    detenerAutoScrollArrastre() {

        if (this.frameAutoScroll !== null) {

            cancelAnimationFrame(this.frameAutoScroll);
            this.frameAutoScroll = null;
        }

        this.posicionCursorArrastre = null;
    }


    // ======================================================
    // MOVIMIENTO Y REDIMENSIONAMIENTO DE PROGRAMACIONES
    // ======================================================

    /** Registra los eventos de ajuste sin modificar el arrastre de playlists. */
    inicializarEventosAjuste() {
        const pista = document.getElementById("bloquesCalendarioDiario");
        $(pista).off("pointerdown.ajuste").on("pointerdown.ajuste", ".pc-ajustable", event => {
            this.iniciarAjusteProgramacion(event.originalEvent, event.currentTarget);
        });
    }

    /** Captura la posición original y prepara una previsualización temporal. */
    iniciarAjusteProgramacion(event, elemento) {
        if (event.button !== 0 || event.pointerType === "touch" || this.navegando ||
            this.arrastrePlaylist || this.ajusteProgramacion || this.principal.editor.guardando ||
            $(event.target).closest("button").length || $("#modalProgramacion").hasClass("show")) return;

        const programacion = this.principal.programaciones.find(p =>
            String(p.id_programacion) === elemento.dataset.idProgramacion);
        if (!programacion || this.convertirFecha(programacion.fecha_fin) <= new Date()) return;

        const pista = document.getElementById("bloquesCalendarioDiario");
        const fecha = this.principal.fechaSeleccionada;
        const dia = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
        const inicio = this.convertirFecha(programacion.fecha_inicio);
        const fin = this.convertirFecha(programacion.fecha_fin);
        const siguiente = new Date(dia); siguiente.setDate(siguiente.getDate() + 1);
        // Los intervalos que abarcan dos vistas diarias se editan desde el modal.
        if (inicio < dia || fin > siguiente) return;

        const estado = {
            programacion, elemento, pista, dia, inicio, fin,
            modo: event.target.dataset.ajuste || "mover",
            cursorInicial: event.clientY - pista.getBoundingClientRect().top,
            pointerId: event.pointerId, activo: false, intervalo: null
        };
        this.ajusteProgramacion = estado;
        const mover = e => { if (e.pointerId === estado.pointerId) this.previsualizarAjuste(e); };
        const terminar = e => { if (e.pointerId === estado.pointerId) this.finalizarAjuste(e.type === "pointerup", e); };
        const cancelar = () => this.finalizarAjuste(false);
        const teclado = e => { if (e.key === "Escape") cancelar(); };
        estado.limpiar = () => {
            window.removeEventListener("pointermove", mover);
            window.removeEventListener("pointerup", terminar);
            window.removeEventListener("pointercancel", terminar);
            window.removeEventListener("blur", cancelar);
            window.removeEventListener("keydown", teclado);
        };
        window.addEventListener("pointermove", mover);
        window.addEventListener("pointerup", terminar);
        window.addEventListener("pointercancel", terminar);
        window.addEventListener("blur", cancelar);
        window.addEventListener("keydown", teclado);
    }

    /** Calcula el intervalo candidato sin modificar los datos originales. */
    previsualizarAjuste(event) {
        const a = this.ajusteProgramacion;
        if (!a) return;
        const desplazamiento = event.clientY - a.pista.getBoundingClientRect().top - a.cursorInicial;
        if (!a.activo && Math.abs(desplazamiento) < 4) return;
        if (!a.activo) {
            a.activo = true;
            this.ocultarPopoverProgramacion();
            a.elemento.classList.add("pc-ajustando");
            a.indicador = $("<div>", { class: "pc-ajuste-preview" }).appendTo(a.pista);
        }
        event.preventDefault();
        const delta = Math.round(desplazamiento / a.pista.clientHeight * 1440 / 15) * 15;
        const inicio = new Date(a.inicio);
        const fin = new Date(a.fin);
        if (a.modo !== "fin") inicio.setMinutes(inicio.getMinutes() + delta);
        if (a.modo !== "inicio") fin.setMinutes(fin.getMinutes() + delta);
        const intervalo = { inicio, fin };
        const siguiente = new Date(a.dia); siguiente.setDate(siguiente.getDate() + 1);
        const error = inicio < a.dia || fin > siguiente ? "Fuera del día visible" :
            this.principal.editor.validarAjusteDirecto(a.programacion, intervalo);
        a.intervalo = intervalo;
        a.error = error;
        const desde = Math.max(0, Math.min(1440, (inicio - a.dia) / 60000));
        const hasta = Math.max(desde, Math.min(1440, (fin - a.dia) / 60000));
        a.indicador.css({ top: `${desde / 1440 * 100}%`, height: `${(hasta - desde) / 1440 * 100}%` })
            .toggleClass("pc-ajuste-invalido", !!error)
            .text(error || `${this.minutosAHora(desde)} – ${this.minutosAHora(hasta)}`);
    }

    /** Libera los eventos y guarda únicamente un cambio válido al soltar. */
    finalizarAjuste(guardar, event = null) {
        const a = this.ajusteProgramacion;
        if (!a) return;
        if (guardar && a.activo && event) this.previsualizarAjuste(event);
        a.limpiar();
        this.ajusteProgramacion = null;
        a.elemento.classList.remove("pc-ajustando");
        a.indicador?.remove();
        if (!a.activo) return;
        // Evitar que el clic posterior al arrastre abra el editor compacto.
        const bloquear = e => { e.preventDefault(); e.stopImmediatePropagation(); };
        a.elemento.addEventListener("click", bloquear, { capture: true, once: true });
        setTimeout(() => a.elemento.removeEventListener("click", bloquear, true), 0);
        if (!guardar || a.error || !a.intervalo) return;
        if (+a.intervalo.inicio === +a.inicio && +a.intervalo.fin === +a.fin) return;
        void this.principal.editor.guardarAjusteDirecto(a.programacion, a.intervalo);
    }

}
