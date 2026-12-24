class ProgramacionReplicacion {

    constructor(principal) {
        this.principal = principal;
        this.procesando = false;
        this.solicitudOrigen = null;
        this.totalOrigen = 0;
        this.confirmacion = null;
        this.transicion = false;
    }

    /** Registra una sola vez los eventos de ambos modales. */
    init() {

        this.modal = $("#modalReplicarProgramacion");
        this.formulario = $("#frmReplicarProgramacion");
        this.modalConfirmacion = $("#modalConfirmarReplicacion");
        this.instancia = bootstrap.Modal.getOrCreateInstance(this.modal[0]);
        this.instanciaConfirmacion = bootstrap.Modal.getOrCreateInstance(this.modalConfirmacion[0]);

        this.modal.on("show.bs.modal.replicacion", event => {
            if (this.ocupado() || !this.principal.configuracion) {
                event.preventDefault();
                return;
            }
            if (!this.transicion) this.prepararFormulario();
        });
        this.modal.on("shown.bs.modal.replicacion", () => {
            if (!this.transicion) this.consultarOrigen();
        });
        this.modal.add(this.modalConfirmacion).on("hide.bs.modal.replicacion", event => {
            if (this.procesando) {
                event.preventDefault();
                return;
            }
            if (event.currentTarget.contains(document.activeElement)) document.activeElement.blur();
        });
        this.modal.on("hidden.bs.modal.replicacion", () => {
            this.cancelarConsultaOrigen();
            if (!this.transicion) this.confirmacion = null;
        });
        this.modalConfirmacion.on("hidden.bs.modal.replicacion", () => {
            this.confirmacion = null;
            if (this.transicion) {

                this.instancia.show();
                this.transicion = false;
                this.consultarOrigen();
            } else {
                $("#btnReplicarProgramacion").trigger("focus");
            }
        });

        this.formulario.on("submit.replicacion", event => event.preventDefault());
        $("#txtFechaOrigenReplicacion").on("change.replicacion", () => this.consultarOrigen());
        this.formulario.on("input.replicacion change.replicacion", "input", () => this.actualizarFormulario());
        $("#btnValidarReplicacion").on("click.replicacion", () => this.validarReplicacion());
        $("#btnConfirmarReplicacion").on("click.replicacion", () => this.replicarProgramacion());
    }

    /** Impide operaciones simultáneas con otros procesos del módulo. */
    ocupado() {
        return this.procesando || this.principal.procesando || this.principal.calendario.navegando || this.principal.editor.guardando || !!this.principal.calendario.ajusteProgramacion;
    }

    /** Inicializa el origen con la fecha visible y el destino desde mañana. */
    prepararFormulario() {
        this.cancelarConsultaOrigen();
        this.confirmacion = null;
        this.totalOrigen = 0;
        this.formulario[0].reset();
        const hoy = new Date();
        const manana = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1);
        const fechaHoy = this.principal.formatearFecha(hoy);

        $("#txtFechaOrigenReplicacion").val(this.principal.formatearFecha(this.principal.fechaSeleccionada));
        $("#txtFechaInicioReplicacion, #txtFechaFinReplicacion").attr("min", fechaHoy).val(this.principal.formatearFecha(manana));
        $("#rdbConservarProgramacion").prop("checked", true);
        $("#infoProgramacionesOrigen").text("Consultando programaciones de origen…");
        this.actualizarFormulario();
    }

    /** Convierte una fecha ISO a fecha local sin desplazamiento UTC. */
    convertirFecha(valor) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(valor || ""))
            return null;

        const fecha = new Date(valor + "T00:00:00");
        return Number.isFinite(fecha.getTime()) && this.principal.formatearFecha(fecha) === valor ? fecha : null;
    }

    /** Cancela consultas obsoletas sin modificar el listado del calendario. */
    cancelarConsultaOrigen() {
        const solicitud = this.solicitudOrigen;
        this.solicitudOrigen = null;
        if (solicitud) solicitud.abort();
    }

    /** Consulta el origen con los mismos límites de fecha que SP07. */
    async consultarOrigen() {
        this.cancelarConsultaOrigen();
        this.totalOrigen = 0;
        this.actualizarFormulario();
        const valor = $("#txtFechaOrigenReplicacion").val();
        const fecha = this.convertirFecha(valor);
        if (!fecha) {
            $("#infoProgramacionesOrigen").text("Selecciona una fecha de origen válida.");
            return;
        }
        const inicio = new Date(fecha);
        const fin = new Date(fecha);
        fin.setDate(fin.getDate() + 1);
        const apertura = this.principal.formatearHora(this.principal.configuracion.hora_apertura);
        const cierre = this.principal.formatearHora(this.principal.configuracion.hora_cierre);

        if (cierre !== "00:00" && cierre < apertura) {
            const [h, m] = cierre.split(":").map(Number);
            inicio.setDate(inicio.getDate() - 1);
            inicio.setHours(h, m, 0, 0);
            fin.setDate(fin.getDate() - 1);
            fin.setHours(h, m, 0, 0);
        }
        $("#infoProgramacionesOrigen").text("Consultando programaciones de origen…");
        const hasta = new Date(fin);
        if (fin.getHours() || fin.getMinutes()) hasta.setDate(hasta.getDate() + 1);
        const solicitud = $.ajax({
            url: this.principal.contenedor.attr("ListarProgramaciones"), type: "GET", cache: false,
            data: { id_calendario: this.principal.idCalendario, fecha_inicio: this.principal.formatearFecha(inicio), fecha_fin: this.principal.formatearFecha(hasta) }
        });
        this.solicitudOrigen = solicitud;
        try {
            const response = await solicitud;
            if (this.solicitudOrigen !== solicitud) return;
            this.principal.validarRespuesta(response);
            if (!Array.isArray(response.Data)) throw new Error("El listado de origen no es válido.");
            this.totalOrigen = response.Data.filter(item => {
                const fechaInicio = this.principal.calendario.convertirFecha(item.fecha_inicio);
                return fechaInicio >= inicio && fechaInicio < fin;
            }).length;
            $("#infoProgramacionesOrigen").text(this.totalOrigen ? `${this.totalOrigen} programaciones de origen.` : "El día seleccionado no contiene programaciones para replicar.");
        } catch (error) {
            if (this.solicitudOrigen === solicitud) $("#infoProgramacionesOrigen").text(this.mensajeError(error));
        } finally {
            if (this.solicitudOrigen === solicitud) {
                this.solicitudOrigen = null;
                this.actualizarFormulario();
            }
        }
    }

    /** Obtiene los datos y cuenta todas las fechas destino inclusivas, excepto el origen. */
    obtenerDatos() {
        const origen = $("#txtFechaOrigenReplicacion").val();
        const desde = $("#txtFechaInicioReplicacion").val();
        const hasta = $("#txtFechaFinReplicacion").val();
        const inicio = this.convertirFecha(desde), fin = this.convertirFecha(hasta);
        const modo = this.formulario.find("[name='modoReplicacion']:checked").val();
        let error = "", total = 0;

        if (!this.convertirFecha(origen) || !inicio || !fin) error = "Selecciona fechas válidas.";
        else if (desde < this.principal.formatearFecha(new Date())) error = "La fecha inicial no puede ser anterior a hoy.";
        else if (fin < inicio) error = "La fecha final no puede ser menor a la inicial.";
        else if ((Date.parse(hasta) - Date.parse(desde)) / 86400000 > 365) error = "El período no puede superar 366 días.";
        else if (modo !== "0" && modo !== "1") error = "Selecciona el modo de replicación.";
        else {
            for (const dia = new Date(inicio); dia <= fin; dia.setDate(dia.getDate() + 1)) {
                if (this.principal.formatearFecha(dia) !== origen) total++;
            }
            if (!total) error = "No hay fechas destino seleccionadas distintas del origen.";
        }

        return { error, total, datos: { id_calendario: this.principal.idCalendario, fecha_origen: origen, fecha_inicio: desde, fecha_fin: hasta, dias_semana: "1111111", reemplazar_existentes: modo === "1" } };
    }

    /**
    * Actualiza las validaciones del formulario, muestra los errores
    * del período y bloquea las operaciones inválidas.
    *
    * @returns {Object} Resultado de la validación del formulario.
    */
    actualizarFormulario() {

        const resultado = this.obtenerDatos();

        // Mostrar u ocultar la alerta del período de replicación.
        $("#alertaPeriodoReplicacion").toggleClass("d-none", !resultado.error);

        $("#mensajeAlertaPeriodoReplicacion").text(resultado.error || "");

        // Mostrar la advertencia del modo reemplazar.
        $("#avisoReemplazarProgramacion").toggleClass("d-none", !resultado.datos.reemplazar_existentes);

        // Bloquear el botón cuando exista una condición inválida.
        $("#btnValidarReplicacion").prop("disabled", !!resultado.error || !this.totalOrigen || !!this.solicitudOrigen || this.ocupado());

        return resultado;
    }

    /** Conserva el mensaje real devuelto por el backend. */
    mensajeError(error) {
        return this.principal.limpiarMensajeError(this.principal.obtenerMensajeError(error));
    }

    /** Bloquea los controles durante una solicitud y libera el estado al finalizar. */
    bloquear(estado) {
        this.procesando = estado;
        this.principal.procesando = estado;
        this.modal.add(this.modalConfirmacion).find("input, button").prop("disabled", estado);
        if (estado) Loading();
        else {
            StopLoading();
            this.actualizarFormulario();
            $("#btnConfirmarReplicacion").prop("disabled", !this.confirmacion?.total);
        }
    }

    /** Solicita la validación masiva y conserva una instantánea para confirmar. */
    async validarReplicacion() {
        if (this.ocupado() || this.solicitudOrigen || !this.totalOrigen) return;
        const resultado = this.actualizarFormulario();

        if (resultado.error) return;
        this.confirmacion = null;
        this.bloquear(true);

        try {
            const response = await $.ajax({
                url: this.principal.contenedor.attr("ValidarReplicacion"),
                type: "POST",
                data: resultado.datos
            });

            this.principal.validarRespuesta(response);
            const filas = response.Data;

            if (!Array.isArray(filas) || !filas.length || filas.length !== resultado.total) throw new Error("La validación no devolvió todas las fechas seleccionadas.");
            const huella = filas[0].huella_replicacion;

            if (!/^[0-9a-f]{64}$/i.test(huella || "") || filas.some(f => f.huella_replicacion !== huella || !["DISPONIBLE", "CONFLICTO", "BLOQUEADO"].includes(f.estado))) throw new Error("La validación devuelta por SQL Server no es válida.");
            const total = this.renderizarConfirmacion(filas, resultado.datos.reemplazar_existentes);
            this.confirmacion = { datos: { ...resultado.datos, huella_replicacion: huella }, total };

        } catch (error) {
            Alerts.error(this.mensajeError(error));
        } finally {
            this.bloquear(false);
        }
        if (this.confirmacion) {
            this.transicion = true;
            this.modal.one("hidden.bs.modal.replicacion", () => this.instanciaConfirmacion.show());
            this.instancia.hide();
        }
    }

    /**
    * Renderiza las fechas de destino y los indicadores
    * de acuerdo con el resultado de validación de SQL Server.
    *
    * @param {Array} filas Fechas de destino validadas.
    * @param {boolean} reemplazar Indica si se reemplazarán programaciones.
    * @returns {number} Total de fechas disponibles para replicar.
    */
    renderizarConfirmacion(filas, reemplazar) {

        const fragmento = document.createDocumentFragment();

        let total = 0;
        let omitidas = 0;
        let bloqueadas = 0;

        filas.forEach(fila => {

            const bloqueada = fila.estado === "BLOQUEADO";

            const permiteReemplazar = fila.permite_reemplazar === true || Number(fila.permite_reemplazar) === 1;

            const permitido = fila.estado === "DISPONIBLE" ||
                (
                    fila.estado === "CONFLICTO" &&
                    reemplazar &&
                    permiteReemplazar
                );

            let accion;
            let color;

            // Clasificar cada fecha según su resultado.
            if (permitido) {

                total++;
                accion = fila.estado === "CONFLICTO" ? "Reemplazar" : "Replicar";
                color = "text-success";

            } else if (bloqueada || (reemplazar && !permiteReemplazar)) {

                bloqueadas++;
                accion = "Bloqueada";
                color = "text-danger";

            } else {

                omitidas++;
                accion = "Conservar existente";
                color = "text-secondary";
            }

            const fecha = this.principal.calendario.convertirFecha(
                fila.fecha_destino
            );

            // Construir el detalle de la fecha.
            const tarjeta = $("<div>", {
                class: "border rounded p-2 mb-2"
            }).append(

                $("<div>", { class: "d-flex justify-content-between gap-2" }).append(
                    $("<strong>", { class: "small" }).text(fecha.toLocaleDateString("es-MX")),
                    $("<span>", { class: `small fw-semibold ${color}` }).text(accion)
                ),

                $("<div>", { class: "small text-muted" }).text(`${fila.total_programaciones_existentes} programaciones existentes. ${fila.mensaje || ""}`)
            );

            fragmento.appendChild(tarjeta[0]);
        });

        // Actualizar el detalle y los indicadores.
        $("#detalleConfirmacionReplicacion").empty().append(fragmento);

        $("#replicacionSeleccionadas").text(filas.length);
        $("#replicacionAReplicar").text(total);
        $("#replicacionOmitidas").text(omitidas);
        $("#replicacionBloqueadas").text(bloqueadas);

        return total;
    }

    /** Ejecuta exclusivamente la solicitud validada; SQL revalida la huella. */
    async replicarProgramacion() {
        if (this.ocupado() || !this.confirmacion?.total) return;
        const datos = { ...this.confirmacion.datos };
        let guardado = false;
        this.bloquear(true);

        try {
            const response = await $.ajax({
                url: this.principal.contenedor.attr("ReplicarProgramacion"),
                type: "POST",
                data: datos
            });

            this.principal.validarRespuesta(response);
            guardado = true;
            const r = response.Data;

            await this.principal.calendario.cargarProgramaciones();
            this.principal.calendario.renderizarVistaActual();

            await this.principal.cargarKPICalendario();
            this.transicion = false;
            this.confirmacion = null;
            this.procesando = false;
            this.instanciaConfirmacion.hide();
            Alerts.success(`${response.Message}\nFechas replicadas: ${r.total_fechas_replicadas}\nOmitidas: ${r.total_fechas_omitidas}\nBloqueadas: ${r.total_fechas_bloqueadas}\nProgramaciones creadas: ${r.total_programaciones_creadas}\nProgramaciones eliminadas: ${r.total_programaciones_eliminadas}`, "Replicación de programaciones");

        } catch (error) {
            this.confirmacion = null;
            this.procesando = false;
            this.principal.procesando = false;

            if (guardado) this.transicion = false;
            this.instanciaConfirmacion.hide();
            Alerts.error((guardado ? "La replicación fue guardada, pero no se pudo actualizar la vista. Recarga la página.\n" : "No se confirmó la replicación. Verifica el resultado y valida nuevamente antes de reintentar.\n") + this.mensajeError(error));

        } finally {
            this.bloquear(false);
        }
    }

}
