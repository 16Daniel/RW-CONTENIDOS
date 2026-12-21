class ProgramacionEditor {

    constructor(principal) {

        this.principal = principal;

        this.modal = null;
        this.formulario = null;

        this.guardando = false;
        this.elementoOrigen = null;

        this.programacionSeleccionada = null;


    }

    /**
    * Inicializa los componentes del editor de programaciones.
    */
    init() {

        this.formulario = $("#frmProgramacion");

        this.modal = bootstrap.Modal.getOrCreateInstance(
            document.getElementById("modalProgramacion")
        );

        this.inicializarEventos();
    }

    // ======================================================
    // EVENTOS
    // ======================================================

    /**
    * Registra los eventos del editor evitando
    * duplicar manejadores.
    */
    inicializarEventos() {

        $("#btnNuevaProgramacion").off("click.editor").on("click.editor", (event) => {

            this.abrirNuevaProgramacion(null, event.currentTarget);
        });

        $("#playlistsProgramacion").off("click.editor").on("click.editor", ".pc-playlist", (event) => {

            const idPlaylist = Number($(event.currentTarget).attr("data-id-playlist"));
            this.abrirNuevaProgramacion(idPlaylist, event.currentTarget);
        });

        this.formulario.off("submit.editor").on("submit.editor", (event) => {

            event.preventDefault();
        });

        $("#modalProgramacion").off("hide.bs.modal.editor").on("hide.bs.modal.editor", (event) => {

            if (this.guardando) {

                event.preventDefault();
                return;
            }

            if (document.activeElement && event.currentTarget.contains(document.activeElement)) {

                document.activeElement.blur();
            }
        });

        $("#modalProgramacion").off("hidden.bs.modal.editor").on("hidden.bs.modal.editor", () => {

            this.limpiarFormulario();

            if (this.elementoOrigen?.isConnected) {

                this.elementoOrigen.focus();
            }

            this.elementoOrigen = null;
        });

        this.formulario.off("input.editor change.editor").on("input.editor change.editor", "input, select", () => {

            this.actualizarResumenReproduccion();
            this.validarFormulario();
        });

        $("#btnGuardarProgramacion").off("click.editor").on("click.editor", async () => {

            await this.guardarProgramacion();
        });

        $("#bloquesCalendarioDiario").off("click.editor", ".pc-event").off("click.editor", "[data-accion='editar']").on("click.editor", "[data-accion='editar']", (event) => {

            event.stopPropagation();
            const idProgramacion = $(event.currentTarget).closest(".pc-event").attr("data-id-programacion");
            this.abrirEditarProgramacion(idProgramacion, event.currentTarget);
        });

        $("#btnEliminarProgramacion").off("click.editor").on("click.editor", async () => {

            await this.eliminarProgramacion();
        });

        $("#bloquesCalendarioDiario").off("click.editor", "[data-accion='eliminar']").on("click.editor", "[data-accion='eliminar']", async (event) => {

            event.stopPropagation();
            const idProgramacion = $(event.currentTarget).closest(".pc-event").attr("data-id-programacion");
            const programacion = this.principal.programaciones.find(item => String(item.id_programacion) === String(idProgramacion));

            if (!programacion) {

                Alerts.error("No se encontró la programación seleccionada.");
                return;
            }

            await this.eliminarProgramacion(programacion);
        });

    }

    // ======================================================
    // NUEVA PROGRAMACIÓN
    // ======================================================

    /**
     * Prepara y muestra el formulario para registrar
     * una nueva programación.
     *
     * @param {number|null} idPlaylist Playlist preseleccionada.
     * @param {HTMLElement|null} elementoOrigen Control de apertura.
     * @param {string|null} horaInicial Hora inicial preseleccionada.
     */
    abrirNuevaProgramacion(idPlaylist = null, elementoOrigen = null, horaInicial = null) {

        if (this.guardando || this.principal.calendario.navegando)
            return;

        if (!this.principal.configuracion) {

            Alerts.error("No existe una configuración del calendario.");
            return;
        }

        if (!this.principal.playlists.length) {

            Alerts.warning("No existen playlists activas disponibles.");
            return;
        }

        const hoy = this.principal.formatearFecha(new Date());
        const fechaSeleccionada = this.principal.formatearFecha(this.principal.fechaSeleccionada);

        if (this.principal.vistaActual === "dia" && fechaSeleccionada < hoy) {

            Alerts.warning(
                "No se pueden registrar programaciones en fechas pasadas."
            );

            return;
        }

        if (idPlaylist !== null) {

            const playlist = this.principal.playlists.find(item => Number(item.id_playlist) === idPlaylist);

            if (!playlist) {

                Alerts.error("La playlist seleccionada no está disponible.");
                return;
            }
        }

        this.limpiarFormulario();
        this.elementoOrigen = elementoOrigen;
        this.principal.llenarSelectPlaylists();
        $("#txtFechaProgramacion").attr("min", hoy).val(fechaSeleccionada < hoy ? hoy : fechaSeleccionada);
        const horaApertura = this.principal.formatearHora(this.principal.configuracion.hora_apertura);
        $("#txtHoraInicioProgramacion").val(horaInicial ?? horaApertura);

        if (idPlaylist !== null) {

            $("#ddlPlaylistProgramacion").val(idPlaylist);
        }

        this.actualizarResumenReproduccion();
        this.validarFormulario(false);
        this.modal.show();
    }

    /**
    * Restablece los valores y estados de validación
    * del formulario de programación.
    */
    limpiarFormulario() {

        this.formulario[0].reset();

        this.formulario.removeClass("was-validated");

        this.formulario.find("input, select").each(function () {

            this.setCustomValidity("");
            $(this).removeClass("is-valid is-invalid");
        });

        $("#ddlPlaylistProgramacion").val("");
        $("#txtFechaProgramacion").val("");
        $("#txtHoraInicioProgramacion").val("");
        $("#txtHoraFinProgramacion").val("");
        $("#resumenHoraInicioProgramacion").text("—");
        $("#resumenHoraFinProgramacion").text("—");
        $("#duracionProgramacion").text("—");
        $("#btnGuardarProgramacion").prop("disabled", true);

        this.programacionSeleccionada = null;

        $("#textoTituloProgramacion").text("Programar playlist");
        $("#textoGuardarProgramacion").text("Guardar programación");
        $("#btnEliminarProgramacion").addClass("d-none").prop("disabled", true);

        this.ocultarAlertaHorario();
    }

    // ======================================================
    // RESUMEN DE REPRODUCCIÓN
    // ======================================================

    /**
    * Obtiene el intervalo de reproducción seleccionado.
    * Considera programaciones que finalizan al día siguiente.
    *
    * @returns {Object|null} Intervalo de reproducción válido.
    */
    obtenerIntervaloProgramacion() {

        const fecha = $("#txtFechaProgramacion").val();
        const horaInicio = $("#txtHoraInicioProgramacion").val();
        const horaFin = $("#txtHoraFinProgramacion").val();

        if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(horaInicio) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(horaFin)) {

            return null;
        }

        const inicio = new Date(`${fecha}T${horaInicio}:00`);
        const fin = new Date(`${fecha}T${horaFin}:00`);

        if (Number.isNaN(inicio.getTime()) || Number.isNaN(fin.getTime()) || this.principal.formatearFecha(inicio) !== fecha || horaInicio === horaFin) {

            return null;
        }

        // Considerar el cierre durante el día siguiente.
        if (fin < inicio) {

            fin.setDate(fin.getDate() + 1);
        }

        return { inicio, fin, horaInicio, horaFin };
    }

    /**
    * Actualiza las horas y la duración total
    * del intervalo de reproducción seleccionado.
    */
    actualizarResumenReproduccion() {

        const horaInicio = $("#txtHoraInicioProgramacion").val();
        const horaFin = $("#txtHoraFinProgramacion").val();

        $("#resumenHoraInicioProgramacion").text(horaInicio || "—");
        $("#resumenHoraFinProgramacion").text(horaFin || "—");

        const intervalo = this.obtenerIntervaloProgramacion();

        if (!intervalo) {

            $("#duracionProgramacion").text("—");
            return;
        }

        const minutosTotales = Math.round((intervalo.fin - intervalo.inicio) / 60000);
        const horas = Math.floor(minutosTotales / 60);
        const minutos = minutosTotales % 60;
        const duracion = [];

        if (horas > 0) {

            duracion.push(`${horas} h`);
        }

        if (minutos > 0) {

            duracion.push(`${minutos} min`);
        }

        $("#duracionProgramacion").text(duracion.join(" "));
    }

    // ======================================================
    // VALIDACIONES
    // ======================================================

    /**
    * Determina si el intervalo seleccionado se encuentra
    * completamente dentro del horario operativo configurado.
    *
    * @param {Object} intervalo Intervalo de programación.
    * @returns {boolean} Resultado de la validación.
    */
    validarHorarioOperativo(intervalo) {

        const configuracion = this.principal.configuracion;

        const apertura = this.principal.formatearHora(configuracion.hora_apertura);
        const cierre = this.principal.formatearHora(configuracion.hora_cierre);
        const fecha = this.principal.formatearFecha(intervalo.inicio);
        const inicioOperativo = new Date(`${fecha}T${apertura}:00`);
        const finOperativo = new Date(`${fecha}T${cierre}:00`);

        // Considerar horarios operativos que terminan al día siguiente.
        if (cierre < apertura) {

            finOperativo.setDate(finOperativo.getDate() + 1);

            if (intervalo.inicio < inicioOperativo) {

                inicioOperativo.setDate(inicioOperativo.getDate() - 1);
                finOperativo.setDate(finOperativo.getDate() - 1);
            }
        }

        return intervalo.inicio >= inicioOperativo && intervalo.fin <= finOperativo && intervalo.fin > intervalo.inicio;
    }

    /**
    * Busca programaciones que coincidan total o parcialmente
    * con el intervalo seleccionado.
    *
    * Durante la edición excluye el propio registro.
    *
    * @param {Object} intervalo Intervalo de programación.
    * @returns {Object|undefined} Programación en conflicto.
    */
    obtenerConflictoProgramacion(intervalo) {

        return this.principal.programaciones.find(programacion => {

            if (this.programacionSeleccionada && String(programacion.id_programacion) === String(this.programacionSeleccionada.id_programacion)) {

                return false;
            }

            const inicio = this.principal.calendario.convertirFecha(programacion.fecha_inicio);
            const fin = this.principal.calendario.convertirFecha(programacion.fecha_fin);

            return intervalo.inicio < fin && intervalo.fin > inicio;
        });
    }

    /**
    * Establece un mensaje de validación personalizado
    * sobre el control indicado.
    *
    * @param {string} selector Selector del control.
    * @param {string} mensaje Mensaje de validación.
    * @param {boolean} mostrar Indica si se muestra el error.
    */
    establecerErrorCampo(selector, mensaje, mostrar = true) {

        const campo = $(selector);

        campo[0].setCustomValidity(mensaje);

        if (mostrar) {

            campo.addClass("is-invalid");

            campo.siblings(".invalid-feedback").text(mensaje);
        }
    }

    /**
    * Valida los campos y las reglas de negocio del formulario
    * tanto para nuevas programaciones como para su edición.
    *
    * @param {boolean} mostrarErrores Indica si se muestran errores.
    * @returns {boolean} Estado de validez del formulario.
    */
    validarFormulario(mostrarErrores = true) {

        this.ocultarAlertaHorario();

        this.formulario.find("input, select").each(function () {

            this.setCustomValidity("");
            $(this).removeClass("is-invalid");
        });

        const idPlaylist = Number($("#ddlPlaylistProgramacion").val());
        const fecha = $("#txtFechaProgramacion").val();
        const horaInicio = $("#txtHoraInicioProgramacion").val();
        const horaFin = $("#txtHoraFinProgramacion").val();

        const ahora = new Date();
        const hoy = this.principal.formatearFecha(ahora);

        let horarioValido = true;

        const playlist = this.principal.playlists.find(item => Number(item.id_playlist) === idPlaylist);

        // Validar la playlist seleccionada.
        const conservaPlaylistOriginal = this.programacionSeleccionada !== null && Number(this.programacionSeleccionada.id_playlist) === idPlaylist;

        if (!conservaPlaylistOriginal &&
            (!playlist || !(Number(playlist.cantidad_videos) > 0))) {

            this.establecerErrorCampo("#ddlPlaylistProgramacion", "Selecciona una playlist disponible con videos.", mostrarErrores && idPlaylist > 0);
        }

        // Validar la fecha seleccionada.
        const conservaFechaOriginal = this.programacionSeleccionada !== null && fecha === this.principal.formatearFecha(
            this.principal.calendario.convertirFecha(
                this.programacionSeleccionada.fecha_inicio
            )
        );

        if (!fecha || (fecha < hoy && !conservaFechaOriginal)) {

            this.establecerErrorCampo(
                "#txtFechaProgramacion",
                "Selecciona una fecha actual o futura.",
                mostrarErrores && !!fecha
            );
        }

        // Validar campos obligatorios de horario.
        if (!horaInicio) {

            this.establecerErrorCampo(
                "#txtHoraInicioProgramacion",
                "Ingresa la hora de inicio.",
                false
            );
        }

        if (!horaFin) {

            this.establecerErrorCampo(
                "#txtHoraFinProgramacion",
                "Ingresa la hora de fin.",
                false
            );
        }

        // Validar las reglas de negocio del intervalo.
        if (fecha && horaInicio && horaFin) {

            const intervalo = this.obtenerIntervaloProgramacion();

            if (!intervalo) {

                horarioValido = false;

                this.mostrarAlertaHorario(
                    "Horario no válido",
                    "Ingresa un intervalo de reproducción válido."
                );

            } else if (intervalo.fin <= ahora) {

                horarioValido = false;

                this.mostrarAlertaHorario(
                    "Programación finalizada",
                    "No se pueden guardar programaciones finalizadas."
                );

            } else if (!this.validarHorarioOperativo(intervalo)) {

                horarioValido = false;

                const apertura = this.principal.formatearHora(
                    this.principal.configuracion.hora_apertura
                );

                const cierre = this.principal.formatearHora(
                    this.principal.configuracion.hora_cierre
                );

                this.mostrarAlertaHorario(
                    "Horario fuera de operación",
                    `La programación debe estar dentro del horario operativo de ${apertura} a ${cierre}.`
                );

            } else {

                const conflicto = this.obtenerConflictoProgramacion(intervalo);

                if (conflicto) {

                    horarioValido = false;

                    const inicioConflicto =
                        this.principal.calendario.convertirFecha(
                            conflicto.fecha_inicio
                        );

                    const finConflicto =
                        this.principal.calendario.convertirFecha(
                            conflicto.fecha_fin
                        );

                    const inicio = this.formatearFechaHora(
                        inicioConflicto
                    ).substring(11, 16);

                    const fin = this.formatearFechaHora(
                        finConflicto
                    ).substring(11, 16);

                    this.mostrarAlertaHorario(
                        "Superposición de horarios",
                        `La playlist "${conflicto.playlist}" tiene una programación de ${inicio} a ${fin} que coincide con el horario seleccionado.`
                    );
                }
            }
        }

        // Verificar que la programación original no haya finalizado
        // mientras el usuario mantiene abierto el editor.
        if (this.programacionSeleccionada) {

            const finOriginal =
                this.principal.calendario.convertirFecha(
                    this.programacionSeleccionada.fecha_fin
                );

            if (finOriginal <= ahora) {

                horarioValido = false;

                this.mostrarAlertaHorario(
                    "Programación finalizada",
                    "La programación seleccionada ya finalizó y no puede modificarse."
                );
            }
        }

        // Combinar las validaciones HTML con las reglas de negocio.
        const formularioValido = this.formulario[0].checkValidity();

        const valido = formularioValido && horarioValido;

        $("#btnGuardarProgramacion").prop(
            "disabled",
            !valido || this.guardando
        );

        return valido;
    }

    /**
    * Muestra una alerta relacionada con las reglas
    * de negocio del horario de programación.
    *
    * @param {string} titulo Título de la alerta.
    * @param {string} mensaje Descripción del error.
    */
    mostrarAlertaHorario(titulo, mensaje) {

        $("#tituloAlertaHorarioProgramacion").text(titulo);
        $("#mensajeAlertaHorarioProgramacion").text(mensaje);
        $("#alertaHorarioProgramacion").removeClass("d-none");
    }

    /**
    * Oculta la alerta de horario y limpia su contenido.
    */
    ocultarAlertaHorario() {

        $("#alertaHorarioProgramacion").addClass("d-none");
        $("#tituloAlertaHorarioProgramacion").empty();
        $("#mensajeAlertaHorarioProgramacion").empty();
    }

    // ======================================================
    // GUARDADO DE PROGRAMACIONES
    // ======================================================

    /**
    * Convierte una fecha local al formato requerido
    * por el backend para registrar una programación.
    *
    * @param {Date} fecha Fecha y hora local.
    * @returns {string} Fecha en formato yyyy-MM-ddTHH:mm:ss.
    */
    formatearFechaHora(fecha) {

        const dia = this.principal.formatearFecha(fecha);

        const horas = String(fecha.getHours()).padStart(2, "0");
        const minutos = String(fecha.getMinutes()).padStart(2, "0");

        return `${dia}T${horas}:${minutos}:00`;
    }

    /**
    * Registra una nueva programación mediante el backend
    * y actualiza el calendario después de confirmar el guardado.
    */
    async guardarProgramacion() {

        if (this.guardando || this.principal.calendario.navegando)
            return;

        this.formulario.addClass("was-validated");

        if (!this.validarFormulario())
            return;

        const intervalo = this.obtenerIntervaloProgramacion();

        const datos = {
            id_programacion: this.programacionSeleccionada?.id_programacion ?? null,
            id_calendario: this.principal.idCalendario,
            id_playlist: Number($("#ddlPlaylistProgramacion").val()),
            fecha_inicio: this.formatearFechaHora(intervalo.inicio),
            fecha_fin: this.formatearFechaHora(intervalo.fin),
            version_registro: this.programacionSeleccionada?.version_registro ?? null
        };

        let guardadoCorrectamente = false;
        this.guardando = true;
        this.formulario.find("input, select").prop("disabled", true);

        $("#btnGuardarProgramacion").prop("disabled", true);
        $("#btnEliminarProgramacion").prop("disabled", true);

        Loading();

        try {

            const response = await $.ajax({
                url: this.principal.contenedor.attr("GuardarProgramacion"),
                type: "POST",
                data: datos
            });

            this.principal.validarRespuesta(response);
            guardadoCorrectamente = true;

            // Actualizar las programaciones del período visible.
            await this.principal.calendario.cargarProgramaciones();
            this.principal.calendario.renderizarVistaActual();
            // Actualizar las cifras KPI desde el servidor.
            await this.principal.cargarKPICalendario();

            this.guardando = false;
            this.modal.hide();
            Alerts.success(response.Message, "Guardar programación");

        } catch (error) {

            const mensaje = this.principal.limpiarMensajeError(
                this.principal.obtenerMensajeError(error)
            );

            if (guardadoCorrectamente) {

                this.guardando = false;
                this.modal.hide();

                Alerts.error("La programación fue guardada correctamente, pero no fue posible actualizar toda la información del calendario. Recarga la página.\n\n" + mensaje);

            } else {

                Alerts.error(mensaje);
            }

        } finally {

            this.guardando = false;
            this.formulario.find("input, select").prop("disabled", false);

            if (!guardadoCorrectamente) {

                this.validarFormulario();

                $("#btnEliminarProgramacion").prop("disabled", !this.programacionSeleccionada);
            }

            StopLoading();
        }
    }

    // ======================================================
    // EDICIÓN DE PROGRAMACIONES
    // ======================================================

    /**
    * Recupera la programación seleccionada desde memoria
    * y prepara el formulario para su modificación.
    *
    * @param {string} idProgramacion Identificador del registro.
    * @param {HTMLElement} elementoOrigen Control de apertura.
    */
    abrirEditarProgramacion(idProgramacion, elementoOrigen) {

        if (this.guardando || this.principal.calendario.navegando)
            return;

        const programacion = this.principal.programaciones.find(item => String(item.id_programacion) === String(idProgramacion));

        if (!programacion) {

            Alerts.error("No se encontró la programación seleccionada.");
            return;
        }

        const inicio = this.principal.calendario.convertirFecha(programacion.fecha_inicio);

        const fin = this.principal.calendario.convertirFecha(programacion.fecha_fin);

        if (fin <= new Date()) {

            Alerts.warning("No se pueden modificar ni eliminar programaciones finalizadas.");
            return;
        }

        this.limpiarFormulario();

        this.programacionSeleccionada = { ...programacion };
        this.elementoOrigen = elementoOrigen;

        this.principal.llenarSelectPlaylists();

        const idPlaylist = Number(programacion.id_playlist);

        const playlistDisponible = this.principal.playlists.some(item => Number(item.id_playlist) === idPlaylist);

        // Conservar la playlist original si actualmente está inactiva.
        if (!playlistDisponible) {

            $("#ddlPlaylistProgramacion").append($("<option>", { value: idPlaylist, text: `${programacion.playlist} (No disponible)` }));
        }

        $("#ddlPlaylistProgramacion").val(idPlaylist);

        const fechaInicio = this.principal.formatearFecha(inicio);
        const hoy = this.principal.formatearFecha(new Date());

        $("#txtFechaProgramacion").attr("min", fechaInicio < hoy ? fechaInicio : hoy).val(fechaInicio);
        $("#txtHoraInicioProgramacion").val(this.formatearFechaHora(inicio).substring(11, 16));
        $("#txtHoraFinProgramacion").val(this.formatearFechaHora(fin).substring(11, 16));
        $("#textoTituloProgramacion").text("Editar programación");
        $("#textoGuardarProgramacion").text("Guardar cambios");
        $("#btnEliminarProgramacion").removeClass("d-none").prop("disabled", false);

        this.actualizarResumenReproduccion();
        this.validarFormulario(false);
        this.modal.show();
    }

    // ======================================================
    // ELIMINACIÓN DE PROGRAMACIONES
    // ======================================================

    /**
    * Solicita confirmación y elimina una programación
    * desde el calendario o desde el modal de edición.
    *
    * @param {Object} programacion Programación que se desea eliminar.
    */
    async eliminarProgramacion(programacion = this.programacionSeleccionada) {

        if (this.guardando || this.principal.calendario.navegando || !programacion) {

            return;
        }

        const fin = this.principal.calendario.convertirFecha(programacion.fecha_fin);

        if (fin <= new Date()) {

            Alerts.warning(
                "No se pueden eliminar programaciones finalizadas."
            );

            return;
        }

        let eliminadaCorrectamente = false;
        let mostrandoLoading = false;

        // Identificar si la eliminación se realiza desde el modal.
        const desdeModal = $("#modalProgramacion").hasClass("show");

        this.guardando = true;

        if (desdeModal) {

            $("#btnGuardarProgramacion, #btnEliminarProgramacion").prop("disabled", true);
            this.formulario.find("input, select").prop("disabled", true);
        }

        try {

            const confirmado = await Alerts.confirm(`¿Deseas eliminar la programación de "${programacion.playlist}"? ` + "La playlist predeterminada cubrirá el horario disponible.", "Eliminar programación", "Eliminar");

            if (!confirmado)
                return;

            // Validar nuevamente después de la confirmación.
            if (fin <= new Date()) {

                throw new Error(
                    "La programación seleccionada ya finalizó."
                );
            }

            Loading();

            mostrandoLoading = true;

            const response = await $.ajax({

                url: this.principal.contenedor.attr("EliminarProgramacion"),
                type: "POST",
                data: {
                    id_programacion: programacion.id_programacion,
                    id_calendario: this.principal.idCalendario,
                    version_registro: programacion.version_registro
                }
            });

            this.principal.validarRespuesta(response);
            eliminadaCorrectamente = true;

            // Actualizar las programaciones desde SQL Server.
            await this.principal.calendario.cargarProgramaciones();
            this.principal.calendario.renderizarVistaActual();

            // Actualizar las cifras KPI.
            await this.principal.cargarKPICalendario();
            this.guardando = false;

            if (desdeModal) {

                this.modal.hide();
            }

            Alerts.success(
                response.Message,
                "Eliminar programación"
            );

        } catch (error) {

            const mensaje = this.principal.limpiarMensajeError(
                this.principal.obtenerMensajeError(error)
            );

            if (eliminadaCorrectamente) {

                this.guardando = false;

                if (desdeModal) {

                    this.modal.hide();
                }

                Alerts.error("La programación fue eliminada correctamente, pero no fue posible actualizar el calendario. Recarga la página.\n\n" + mensaje
                );

            } else {

                Alerts.error(mensaje);
            }

        } finally {

            this.guardando = false;

            if (desdeModal) {

                this.formulario.find("input, select").prop("disabled", false);

                if (!eliminadaCorrectamente && this.programacionSeleccionada) {

                    $("#btnEliminarProgramacion").prop("disabled", false);
                    this.validarFormulario(false);
                }
            }

            if (mostrandoLoading) {

                StopLoading();
            }
        }
    }


    /** Valida un cambio directo, excluyendo el registro que se modifica. */
    validarAjusteDirecto(programacion, intervalo) {
        const calendario = this.principal.calendario;
        const ahora = new Date();
        if (calendario.convertirFecha(programacion.fecha_fin) <= ahora || intervalo.fin <= ahora)
            return "Programación finalizada";
        if (intervalo.fin <= intervalo.inicio) return "Horario no válido";
        if (!this.validarHorarioOperativo(intervalo)) return "Fuera del horario operativo";
        const conflicto = this.principal.programaciones.find(p =>
            String(p.id_programacion) !== String(programacion.id_programacion) &&
            intervalo.inicio < calendario.convertirFecha(p.fecha_fin) &&
            intervalo.fin > calendario.convertirFecha(p.fecha_inicio));
        return conflicto ? `Superposición con ${conflicto.playlist}` : "";
    }

    /** Guarda un movimiento o redimensionamiento sin utilizar el formulario. */
    async guardarAjusteDirecto(programacion, intervalo) {
        if (this.guardando || this.principal.calendario.navegando) return;
        const errorValidacion = this.validarAjusteDirecto(programacion, intervalo);
        if (errorValidacion) { Alerts.warning(errorValidacion); return; }
        this.guardando = true;
        let guardado = false;
        Loading();
        try {
            const response = await $.ajax({
                url: this.principal.contenedor.attr("GuardarProgramacion"),
                type: "POST",
                data: {
                    id_programacion: programacion.id_programacion,
                    id_calendario: this.principal.idCalendario,
                    id_playlist: programacion.id_playlist,
                    fecha_inicio: this.formatearFechaHora(intervalo.inicio),
                    fecha_fin: this.formatearFechaHora(intervalo.fin),
                    version_registro: programacion.version_registro
                }
            });
            this.principal.validarRespuesta(response);
            guardado = true;
            const scroll = $("#calendarioDiario").scrollTop();
            await this.principal.calendario.cargarProgramaciones();
            this.principal.calendario.renderizarVistaActual();
            requestAnimationFrame(() => $("#calendarioDiario").scrollTop(scroll));
            await this.principal.cargarKPICalendario();
            Alerts.success(response.Message, "Actualizar programación");
        } catch (error) {
            const mensaje = this.principal.limpiarMensajeError(this.principal.obtenerMensajeError(error));
            Alerts.error(guardado ? "La programación se guardó, pero no fue posible actualizar el calendario. Recarga la página.\n\n" + mensaje : mensaje);
        } finally {
            this.guardando = false;
            StopLoading();
        }
    }
}
