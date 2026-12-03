/**
 * Estados operativos de los archivos en la cola de cargas multimedia.
 */
const ESTADOS_CARGA = Object.freeze({
    EN_ESPERA: 'EN_ESPERA',
    TRANSFIRIENDO: 'TRANSFIRIENDO',
    PROCESANDO: 'PROCESANDO',
    COMPLETADO: 'COMPLETADO',
    RECHAZADO: 'RECHAZADO',
    ERROR: 'ERROR',
    PENDIENTE_CONFIRMACION: 'PENDIENTE_CONFIRMACION'
});

/** Biblioteca Multimedia. Primera etapa: maqueta interactiva sin conexión al servidor. */
class BibliotecaMultimedia {

    /** Prepara el estado inicial y los datos de ejemplo del explorador. */
    constructor() {
        this.$modulo = $('#biblioteca-multimedia');
        this.vista = 'cards';
        this.idCarpetaActual = 0;
        this.pagina = 1;
        this.porPagina = 12;
        this.seleccionado = null;
        this.arrastres = 0;

        // Configuración de formatos multimedia recuperada desde SQL Server.
        this.formatosMultimedia = new Map();
        this.formatosMultimediaCargados = false;

        // Controla si existe una consulta de contenido en ejecución.
        this.consultandoContenido = false;

        // Evita solicitudes simultáneas de creación de carpetas.
        this.creandoCarpeta = false;

        // Identificador de la ubicación donde se creará la carpeta.
        this.idCarpetaPadreNueva = 0;

        // Instancia del modal de creación de carpetas.
        this.modalNuevaCarpeta = null;

        // Evita solicitudes simultáneas de renombrado.
        this.renombrandoCarpeta = false;

        // Identificador de la carpeta que se desea renombrar.
        this.idCarpetaRenombrar = null;

        // Instancia del modal de renombrado de carpetas.
        this.modalRenombrarCarpeta = null;

        // Datos ilustrativos. Se reemplazarán por los endpoints del módulo.
        this.elementos = [];

        // Niveles de navegación de la carpeta actual.
        this.rutaCarpeta = [];

        // ========================================================
        // ADMINISTRACIÓN DE CARGAS MULTIMEDIA
        // ========================================================

        // Cola de archivos y resultados de carga.
        this.colaCargas = [];

        // Máximo de solicitudes simultáneas configurado en el servidor.
        this.maxCargasSimultaneas = Number(
            this.$modulo.attr('MaxCargasSimultaneas')
        );

        // Solicitudes AJAX actualmente en ejecución.
        this.cargasActivas = new Map();

        // Identificador consecutivo de cada carga.
        this.secuenciaCarga = 0;

        // Instancia del modal de cargas multimedia.
        this.modalCargasMultimedia = null;

        // Indica si el usuario está abandonando el módulo.
        this.abandonandoModulo = false;

        // Carpetas con archivos registrados pendientes de actualizar.
        this.carpetasPendientesActualizar = new Set();

        // Temporizador para agrupar actualizaciones del explorador.
        this.temporizadorActualizacion = null;

        this.navegandoCarpeta = false;
    }

    /** Inicializa el explorador y registra sus eventos. */
    async init() {
        this.registrarEventos();

        await this.obtenerFormatosMultimedia();
        await this.cargarContenido();
    }

    // ========================================================
    // ACCESO A DATOS
    // ========================================================

    /**
     * Consulta el contenido y la ruta de navegación de una carpeta.
     * @param {number} id Identificador de la carpeta.
     * @param {boolean} silencioso Indica si la actualización se
     * realiza en segundo plano, conservando la navegación actual.
     */
    async cargarContenido(id = this.idCarpetaActual, silencioso = false) {

        if (this.consultandoContenido || this.abandonandoModulo) {
            return;
        }

        this.consultandoContenido = true;

        this.navegandoCarpeta = !silencioso;

        // Consumir las actualizaciones pendientes de esta carpeta.
        const actualizacionPendiente = this.carpetasPendientesActualizar.delete(id);

        let consultaExitosa = false;

        try {

            if (!silencioso) {
                Loading();
            }

            const response = await $.ajax({
                url: this.$modulo.attr('ObtenerContenidoBiblioteca'),
                type: 'GET',
                dataType: 'json',
                cache: false,
                data: {
                    id_carpeta: id === 0 ? null : id
                }
            });

            if (this.abandonandoModulo) {
                return;
            }

            // Validar la respuesta del servidor.
            if (response.Status !== 'OK') {
                throw new Error(response.Message);
            }

            // Consultar la ruta únicamente durante la navegación normal.
            const ruta = silencioso ? this.rutaCarpeta : await this.obtenerRutaCarpeta(id);

            if (ruta === null || this.abandonandoModulo) {
                return;
            }

            // Conservar la selección durante una actualización automática.
            const claveSeleccionada = silencioso ? this.seleccionado?.clave : null;

            // Adaptar los registros a la estructura del explorador.
            this.elementos = response.Data.map(item => ({
                id: item.id_elemento,
                clave: `${item.tipo_elemento}_${item.id_elemento}`,
                carpeta: item.id_carpeta_padre ?? 0,
                nombre: item.nombre,
                tipo: item.tipo_elemento === 'CARPETA' ? 'carpeta' : item.tipo_archivo.toLowerCase(),
                tamano: this.formatearTamano(item.tamanio_bytes),
                fecha: this.formatearFecha(
                    item.fecha_modificacion ?? item.fecha_creacion
                )
            }));

            this.rutaCarpeta = ruta;

            if (!silencioso) {

                // Limpiar la búsqueda únicamente al cambiar de ubicación.
                if (this.idCarpetaActual !== id) {
                    $('#biblioteca-buscar').val('');
                }

                this.pagina = 1;
                this.seleccionado = null;

            } else {

                // Recuperar el elemento seleccionado si continúa disponible.
                this.seleccionado = this.elementos.find(item =>
                    item.clave === claveSeleccionada
                ) || null;
            }

            this.idCarpetaActual = id;
            this.renderizarContenido();
            consultaExitosa = true;

        } catch (error) {

            if (this.abandonandoModulo) {
                return;
            }

            const mensaje = error.responseJSON?.Message || error.message || error.responseText || error.statusText;

            if (silencioso) {

                console.error('Error al actualizar automáticamente la biblioteca:', mensaje);

            } else {

                Alerts.error(mensaje, 'Error al consultar la biblioteca');
            }

        } finally {

            this.consultandoContenido = false;

            this.navegandoCarpeta = false;

            if (!silencioso) {
                StopLoading();
            }

            if (!this.abandonandoModulo) {

                // Conservar la actualización pendiente si la consulta falló.
                if (!consultaExitosa && actualizacionPendiente) {
                    this.carpetasPendientesActualizar.add(id);
                }

                // Procesar cambios recibidos durante una consulta exitosa.
                if (consultaExitosa) {
                    this.programarActualizacionBiblioteca();
                }
            }
        }
    }

    /**
    * Consulta los niveles de navegación de una carpeta.
    * @param {number} id Identificador de la carpeta.
    * @returns {Array} Niveles de navegación.
    */
    async obtenerRutaCarpeta(id) {
        const response = await $.ajax({
            url: this.$modulo.attr('ObtenerRutaCarpeta'),
            type: 'GET',
            dataType: 'json',
            data: {
                id_carpeta: id === 0 ? null : id
            }
        });

        if (response.Status !== 'OK') {
            Alerts.error(response.Message, 'Error');
            return null;
        }

        return response.Data;
    }

    /**
     * Registra una carpeta en la ubicación seleccionada.
     * Mantiene abierto el modal cuando ocurre un error.
     * Actualiza el explorador después de una creación exitosa.
     */
    async crearCarpeta() {

        if (this.creandoCarpeta || this.consultandoContenido) {
            return;
        }

        const nombre = $('#nueva-carpeta-nombre').val().trim();
        const idCarpetaPadre = this.idCarpetaPadreNueva;

        $('#nueva-carpeta-error').addClass('d-none').text('');

        // Validar el nombre de la carpeta.
        if (!nombre) {
            this.mostrarErrorNuevaCarpeta(
                'El nombre de la carpeta es obligatorio.'
            );
            return;
        }

        if (nombre.length > 200) {
            this.mostrarErrorNuevaCarpeta(
                'El nombre no puede exceder 200 caracteres.'
            );
            return;
        }

        this.creandoCarpeta = true;

        // Bloquear el formulario durante el registro.
        $('#formNuevaCarpeta').find(':input').prop('disabled', true);
        $('#modalNuevaCarpeta .btn-close').prop('disabled', true);

        try {

            const response = await $.ajax({
                url: this.$modulo.attr('CrearCarpeta'),
                type: 'POST',
                dataType: 'json',
                data: {
                    nombre: nombre,
                    id_carpeta_padre: idCarpetaPadre === 0
                        ? null
                        : idCarpetaPadre
                }
            });

            // Validar la respuesta del servidor.
            if (response.Status !== 'OK') {
                this.mostrarErrorNuevaCarpeta(response.Message);
                return;
            }

            $('#btnConfirmarNuevaCarpeta').prop('disabled', false);

            // Cerrar el modal después de registrar la carpeta.
            this.modalNuevaCarpeta.hide();

            // Actualizar el contenido de la ubicación actual.
            await this.cargarContenido();

        } catch (error) {

            this.mostrarErrorNuevaCarpeta(
                error.responseJSON?.Message ||
                error.message ||
                error.responseText ||
                error.statusText
            );

        } finally {

            this.creandoCarpeta = false;

            $('#formNuevaCarpeta').find(':input').prop('disabled', false);
            $('#modalNuevaCarpeta .btn-close').prop('disabled', false);
        }
    }

    /**
    * Muestra el error de creación dentro del modal,
    * eliminando los prefijos de error redundantes.
    * @param {string} mensaje Mensaje devuelto por el servidor.
    */
    mostrarErrorNuevaCarpeta(mensaje) {

        const mensajeLimpio = String(mensaje ?? '')
            .replace(/^(?:Error:\s*)+/i, '')
            .trim();

        $('#nueva-carpeta-error')
            .text(mensajeLimpio)
            .removeClass('d-none');
    }

    /**
    * Muestra el error de renombrado dentro del modal,
    * eliminando los prefijos de error redundantes.
    * @param {string} mensaje Mensaje devuelto por el servidor.
    */
    mostrarErrorRenombrarCarpeta(mensaje) {

        const mensajeLimpio = String(mensaje ?? '')
            .replace(/^(?:Error:\s*)+/i, '')
            .trim();

        $('#renombrar-carpeta-error')
            .text(mensajeLimpio)
            .removeClass('d-none');
    }

    /**
    * Guarda el nuevo nombre de una carpeta mediante el Controller.
    * Mantiene abierto el modal cuando ocurre un error.
    * Actualiza el explorador después de una operación exitosa.
    */
    async renombrarCarpeta() {

        // Evitar operaciones simultáneas.
        if (this.renombrandoCarpeta ||
            this.creandoCarpeta ||
            this.consultandoContenido) {
            return;
        }

        const nombre = $('#renombrar-carpeta-nombre').val().trim();
        const idCarpeta = this.idCarpetaRenombrar;

        $('#renombrar-carpeta-error').addClass('d-none').text('');

        // Validar el identificador de la carpeta.
        if (!Number.isInteger(idCarpeta) || idCarpeta <= 0) {
            this.mostrarErrorRenombrarCarpeta(
                'El identificador de la carpeta no es válido.'
            );
            return;
        }

        // Validar el nuevo nombre.
        if (!nombre) {
            this.mostrarErrorRenombrarCarpeta(
                'El nombre de la carpeta es obligatorio.'
            );
            return;
        }

        if (nombre.length > 200) {
            this.mostrarErrorRenombrarCarpeta(
                'El nombre no puede exceder 200 caracteres.'
            );
            return;
        }

        this.renombrandoCarpeta = true;

        // Bloquear el formulario durante la operación.
        $('#formRenombrarCarpeta').find(':input').prop('disabled', true);
        $('#modalRenombrarCarpeta .btn-close').prop('disabled', true);

        try {

            const response = await $.ajax({
                url: this.$modulo.attr('RenombrarCarpeta'),
                type: 'POST',
                dataType: 'json',
                data: {
                    id_carpeta: idCarpeta,
                    nombre: nombre
                }
            });

            // Validar la respuesta del servidor.
            if (response.Status !== 'OK') {
                this.mostrarErrorRenombrarCarpeta(response.Message);
                return;
            }

            // Permitir el cierre después de una respuesta exitosa.
            $('#btnConfirmarRenombrarCarpeta').prop('disabled', false);

            this.modalRenombrarCarpeta.hide();

            // Actualizar el contenido de la ubicación actual.
            await this.cargarContenido();

        } catch (error) {

            this.mostrarErrorRenombrarCarpeta(
                error.responseJSON?.Message ||
                error.message ||
                error.responseText ||
                error.statusText
            );

        } finally {

            // Liberar el control de la operación.
            this.renombrandoCarpeta = false;

            $('#formRenombrarCarpeta').find(':input').prop('disabled', false);
            $('#modalRenombrarCarpeta .btn-close').prop('disabled', false);
        }
    }

    /**
    * Recupera los formatos multimedia vigentes desde SQL Server
    * y configura las extensiones permitidas para la carga de archivos.
    */
    async obtenerFormatosMultimedia() {
        this.formatosMultimediaCargados = false;
        this.formatosMultimedia.clear();

        const $input = $('#biblioteca-file-input');

        $input.prop('disabled', true).removeAttr('accept');
        $('#biblioteca-subir').prop('disabled', true);

        try {
            const response = await $.ajax({
                url: this.$modulo.attr('ObtenerFormatosMultimedia'),
                type: 'GET',
                dataType: 'json'
            });

            if (response.Status !== 'OK') {
                throw new Error(response.Message || 'No fue posible consultar los formatos multimedia.');
            }

            if (!Array.isArray(response.Data) || response.Data.length === 0) {
                throw new Error('No existen formatos multimedia configurados.');
            }

            const formatos = new Map();

            // Organizar las configuraciones por extensión.
            response.Data.forEach(configuracion => {
                configuracion.FormatosPermitidos.forEach(formato => {
                    const extension = formato.trim().toLowerCase();

                    if (!/^[a-z0-9]+$/.test(extension)) {
                        throw new Error(`Extensión multimedia inválida: ${extension}`);
                    }

                    if (formatos.has(extension)) {
                        throw new Error(`La extensión ${extension} tiene configuraciones duplicadas.`);
                    }

                    formatos.set(extension, {
                        idTipoArchivo: configuracion.IdTipoArchivo,
                        tamanioMaximoBytes: configuracion.TamanioMaximoBytes
                    });
                });
            });

            if (formatos.size === 0) {
                throw new Error('No existen extensiones multimedia permitidas.');
            }

            this.formatosMultimedia = formatos;

            // Configurar dinámicamente el selector de archivos.
            const accept = Array.from(formatos.keys()).map(extension => `.${extension}`).join(',');

            $input.attr('accept', accept).prop('disabled', false);
            $('#biblioteca-subir').prop('disabled', false);

            this.formatosMultimediaCargados = true;

        } catch (error) {
            const mensaje = error.responseJSON?.Message
                || error.message
                || error.responseText
                || error.statusText
                || 'No fue posible consultar los formatos multimedia.';

            Alerts.error(mensaje);
        }
    }

    /**
    * Obtiene la extensión normalizada de un nombre de archivo.
    * @param {string} nombre Nombre del archivo.
    * @returns {string} Extensión sin punto y en minúsculas.
    */
    obtenerExtensionArchivo(nombre) {
        const posicion = nombre.lastIndexOf('.');

        return posicion > 0
            ? nombre.substring(posicion + 1).toLowerCase()
            : '';
    }

    /**
    * Detiene el administrador de cargas cuando el usuario
    * abandona la página de Biblioteca Multimedia.
    * Cancela solicitudes activas y descarta archivos pendientes.
    */
    cancelarCargasModulo() {

        if (this.abandonandoModulo) {
            return;
        }

        // Impedir que se inicien nuevas solicitudes.
        this.abandonandoModulo = true;

        // Cancelar actualizaciones pendientes del explorador.
        if (this.temporizadorActualizacion !== null) {

            clearTimeout(this.temporizadorActualizacion);

            this.temporizadorActualizacion = null;
        }

        // Cancelar las solicitudes AJAX activas.
        for (const solicitud of this.cargasActivas.values()) {

            if (solicitud && typeof solicitud.abort === 'function') {
                solicitud.abort();
            }
        }

        // Liberar las referencias a los archivos seleccionados.
        for (const carga of this.colaCargas) {
            carga.archivo = null;
        }

        // Limpiar el estado del administrador.
        this.cargasActivas.clear();
        this.carpetasPendientesActualizar.clear();
        this.colaCargas.length = 0;
    }

    // ========================================================
    // ADMINISTRACIÓN DE CARGAS MULTIMEDIA
    // ========================================================

    /**
    * Verifica si el archivo ya se encuentra en la cola
    * para la misma carpeta de destino.
    */
    esArchivoDuplicado(archivo, idCarpeta) {
        return this.colaCargas.some(carga =>
            carga.idCarpeta === idCarpeta &&
            carga.nombre === archivo.name &&
            carga.tamanioBytes === archivo.size &&
            carga.ultimaModificacion === archivo.lastModified &&
            carga.estado !== ESTADOS_CARGA.RECHAZADO &&
            carga.estado !== ESTADOS_CARGA.ERROR
        );
    }

    /**
    * Valida el archivo utilizando las configuraciones multimedia vigentes.
    * @param {File} archivo Archivo seleccionado.
    * @returns {string|null} Mensaje de error o null si es válido.
    */
    validarArchivoCarga(archivo) {
        if (!this.formatosMultimediaCargados) {
            return 'No se encuentran disponibles las configuraciones multimedia.';
        }

        if (!(archivo instanceof File)) {
            return 'El archivo seleccionado no es válido.';
        }

        const extension = this.obtenerExtensionArchivo(archivo.name);
        const configuracion = this.formatosMultimedia.get(extension);

        if (!configuracion) {
            const formatosPermitidos = Array.from(this.formatosMultimedia.keys()).map(formato => formato.toUpperCase()).join(', ');

            return `Formato no permitido. Los formatos admitidos son: ${formatosPermitidos}.`;
        }

        if (archivo.size <= 0) {
            return 'El archivo está vacío.';
        }

        // Validar el tamaño máximo cuando esté configurado en SQL Server.
        const tamanioMaximo = configuracion.tamanioMaximoBytes;

        if (tamanioMaximo != null && archivo.size > tamanioMaximo) {
            return `El archivo supera el tamaño máximo permitido de ${this.formatearTamano(tamanioMaximo)}.`;
        }

        return null;
    }

    /**
    * Incorpora archivos a la cola de cargas multimedia.
    * Conserva la ubicación de destino de cada archivo y valida
    * sus condiciones básicas antes de iniciar la transferencia.
    * @param {FileList|File[]} archivos Archivos seleccionados.
    */
    agregarArchivosCola(archivos) {

        if (!archivos || archivos.length === 0 || this.abandonandoModulo) {
            return;
        }

        if (!this.formatosMultimediaCargados) {
            Alerts.error('No se encuentran disponibles las configuraciones multimedia.');
            return;
        }

        // Evitar asignar archivos a una ubicación durante la navegación.
        if (this.consultandoContenido && this.navegandoCarpeta) {

            Alerts.error(
                'Espera a que termine la navegación de la carpeta.'
            );

            return;
        }

        // Conservar la carpeta de destino.
        const idCarpeta = this.idCarpetaActual;

        // Construir la ruta de destino.
        const niveles = this.rutaCarpeta.filter(carpeta => carpeta.nivel !== 0).map(carpeta => carpeta.nombre_carpeta);

        const ubicacion = ['Biblioteca', ...niveles].join(' / ');

        // Incorporar los archivos a la cola existente.
        Array.from(archivos).forEach(archivo => {

            let error = this.validarArchivoCarga(archivo);

            // Evitar cargas duplicadas en la misma carpeta de destino.
            if (!error && this.esArchivoDuplicado(archivo, idCarpeta)) {
                error = 'Este archivo ya fue agregado a la fila de carga.';
            }

            const carga = {
                id: ++this.secuenciaCarga,
                archivo: error ? null : archivo,
                nombre: archivo?.name || 'Archivo desconocido',
                tamanioBytes: archivo?.size || 0,
                ultimaModificacion: archivo?.lastModified ?? null,
                idCarpeta: idCarpeta,
                ubicacion: ubicacion,
                estado: error ? ESTADOS_CARGA.RECHAZADO : ESTADOS_CARGA.EN_ESPERA,
                progreso: 0,
                mensaje: error || '',
                errores: []
            };

            this.colaCargas.push(carga);

        });


        // Actualizar el administrador de cargas.
        this.actualizarResumenCargas();
        this.renderizarListadoCargas();
        this.abrirModalCargas();

        // Iniciar el procesamiento de los archivos pendientes.
        this.procesarColaCargas();
    }

    /**
    * Procesa los archivos pendientes respetando el límite
    * de cargas simultáneas configurado en la plataforma.
    */
    procesarColaCargas() {

        if (this.abandonandoModulo) {
            return;
        }

        const limite = Number.isInteger(this.maxCargasSimultaneas) &&
            this.maxCargasSimultaneas > 0
            ? this.maxCargasSimultaneas
            : 2;

        while (this.cargasActivas.size < limite) {

            const carga = this.colaCargas.find(item =>
                item.estado === ESTADOS_CARGA.EN_ESPERA
            );

            if (!carga) {
                break;
            }

            this.iniciarCarga(carga);
        }
    }

    /**
    * Ejecuta la transferencia y procesamiento de un archivo.
    * Libera el espacio de ejecución al finalizar la solicitud.
    * @param {Object} carga Registro de la cola de cargas.
    */
    async iniciarCarga(carga) {

        // Reservar un espacio dentro de las cargas simultáneas.
        this.cargasActivas.set(carga.id, null);

        carga.estado = ESTADOS_CARGA.TRANSFIRIENDO;
        carga.progreso = 0;
        carga.mensaje = '';
        carga.errores = [];

        this.actualizarTarjetaCarga(carga);
        this.actualizarResumenCargas();

        try {

            const solicitud = this.enviarArchivoMultimedia(carga);

            this.cargasActivas.set(carga.id, solicitud);

            const respuesta = await solicitud;

            if (this.abandonandoModulo) {
                return;
            }

            this.procesarRespuestaCarga(carga, respuesta);

        } catch (error) {

            if (this.abandonandoModulo) {
                return;
            }

            this.procesarErrorCarga(carga, error);

        } finally {

            // Liberar la referencia al archivo original.
            carga.archivo = null;

            // Liberar el espacio de ejecución.
            this.cargasActivas.delete(carga.id);

            if (!this.abandonandoModulo) {

                this.actualizarTarjetaCarga(carga);
                this.actualizarResumenCargas();

                // Continuar con los archivos pendientes.
                this.procesarColaCargas();
            }
        }
    }

    /**
    * Actualiza los indicadores y el progreso general
    * del administrador de cargas multimedia.
    */
    actualizarResumenCargas() {

        const total = this.colaCargas.length;

        let completados = 0;
        let enProceso = 0;
        let enEspera = 0;
        let errores = 0;
        let pendientesConfirmacion = 0;

        // Contabilizar los archivos según su estado.
        this.colaCargas.forEach(carga => {

            switch (carga.estado) {

                case ESTADOS_CARGA.COMPLETADO:
                    completados++;
                    break;

                case ESTADOS_CARGA.TRANSFIRIENDO:
                case ESTADOS_CARGA.PROCESANDO:
                    enProceso++;
                    break;

                case ESTADOS_CARGA.EN_ESPERA:
                    enEspera++;
                    break;

                case ESTADOS_CARGA.RECHAZADO:
                case ESTADOS_CARGA.ERROR:
                    errores++;
                    break;

                case ESTADOS_CARGA.PENDIENTE_CONFIRMACION:
                    pendientesConfirmacion++;
                    break;
            }
        });

        // Calcular el progreso general de procesamiento.
        const procesados = completados + errores + pendientesConfirmacion;

        const porcentaje = total > 0 ? Math.round((procesados / total) * 100) : 0;

        // Actualizar indicadores.
        $('#biblioteca-cargas-completados').text(completados);
        $('#biblioteca-cargas-en-proceso').text(enProceso);
        $('#biblioteca-cargas-en-espera').text(enEspera);
        $('#biblioteca-cargas-errores').text(errores);

        // Actualizar progreso general.
        $('#biblioteca-cargas-porcentaje').text(`${porcentaje}%`);

        $('#biblioteca-cargas-barra').css('width', `${porcentaje}%`);

        $('#biblioteca-cargas-progress').attr('aria-valuenow', porcentaje);

        $('#biblioteca-cargas-procesados').text(`${procesados} de ${total} archivos procesados`);

        // Informar resultados pendientes de confirmación.
        if (pendientesConfirmacion > 0) {
            $('#biblioteca-cargas-procesados').append(
                document.createTextNode(
                    ` · ${pendientesConfirmacion} pendientes de confirmación`
                )
            );
        }

        // Alternar entre el estado vacío y el contenido.
        $('#biblioteca-cargas-vacio').toggleClass('d-none', total > 0);

        $('#biblioteca-cargas-contenido').toggleClass('d-none', total === 0);

        // Actualizar contador del botón Cargas.
        const pendientes = enProceso + enEspera;

        $('#biblioteca-cargas-contador').text(pendientes).toggleClass('d-none', pendientes === 0);

        // Habilitar la limpieza si existen resultados disponibles.
        $('#biblioteca-limpiar-cargas').prop(
            'disabled',
            !this.colaCargas.some(carga =>
                this.esCargaFinalizada(carga) &&
                !carga.eliminando
            )
        );
    }

    /**
    * Envía el archivo al servidor mediante una solicitud AJAX.
    * Monitorea el progreso real de transferencia.
    * @param {Object} carga Registro de la cola de cargas.
    * @returns {JQuery.jqXHR} Solicitud HTTP activa.
    */
    enviarArchivoMultimedia(carga) {

        const datos = new FormData();

        datos.append('archivo', carga.archivo);

        // Conservar la carpeta asignada originalmente.
        if (carga.idCarpeta > 0) {
            datos.append('id_carpeta', carga.idCarpeta);
        }

        return $.ajax({

            url: this.$modulo.attr('SubirArchivoMultimedia'),
            type: 'POST',
            data: datos,
            dataType: 'json',
            processData: false,
            contentType: false,

            xhr: () => {

                const xhr = $.ajaxSettings.xhr();

                // Monitorear los bytes transferidos al servidor.
                xhr.upload.addEventListener('progress', evento => {

                    if (this.abandonandoModulo ||
                        !evento.lengthComputable ||
                        evento.total <= 0 ||
                        carga.estado !== ESTADOS_CARGA.TRANSFIRIENDO) {
                        return;
                    }

                    const porcentaje = Math.min(
                        99,
                        Math.floor(
                            (evento.loaded / evento.total) * 100
                        )
                    );

                    if (carga.progreso !== porcentaje) {

                        carga.progreso = porcentaje;

                        this.actualizarTarjetaCarga(carga);
                    }
                });

                // La transferencia terminó, pero el servidor
                // todavía debe validar y registrar el archivo.
                xhr.upload.addEventListener('load', () => {

                    if (this.abandonandoModulo ||
                        carga.estado !== ESTADOS_CARGA.TRANSFIRIENDO) {
                        return;
                    }

                    carga.progreso = 100;
                    carga.estado = ESTADOS_CARGA.PROCESANDO;

                    this.actualizarTarjetaCarga(carga);
                    this.actualizarResumenCargas();
                });

                return xhr;
            }
        });
    }

    /**
     * Interpreta el resultado devuelto por el servicio multimedia.
     * @param {Object} carga Registro de la cola de cargas.
     * @param {Object} respuesta Resultado devuelto por el servidor.
     */
    procesarRespuestaCarga(carga, respuesta) {

        carga.mensaje = respuesta?.Message || '';

        carga.errores = Array.isArray(respuesta?.Validacion?.Errores)
            ? respuesta.Validacion.Errores
            : [];

        switch (respuesta?.Status) {

            case 'OK':

                carga.estado = ESTADOS_CARGA.COMPLETADO;
                carga.progreso = 100;
                carga.idArchivo = respuesta.IdArchivo;

                // Notificar que el contenido de la carpeta cambió.
                this.registrarActualizacionBiblioteca(carga.idCarpeta);

                break;

            case 'RECHAZADO':

                carga.estado = ESTADOS_CARGA.RECHAZADO;

                break;

            case 'ERROR':

                carga.estado = ESTADOS_CARGA.ERROR;

                break;

            case 'PENDIENTE_CONFIRMACION':

                carga.estado = ESTADOS_CARGA.PENDIENTE_CONFIRMACION;

                break;

            default:

                carga.estado = ESTADOS_CARGA.PENDIENTE_CONFIRMACION;

                carga.mensaje =
                    'El servidor devolvió una respuesta no reconocida: ' +
                    JSON.stringify(respuesta);

                break;
        }
    }

    /**
    * Procesa errores HTTP o interrupciones de comunicación.
    * Evita confirmar como fallida una operación cuyo resultado
    * definitivo no pudo ser recibido desde el servidor.
    * @param {Object} carga Registro de la cola de cargas.
    * @param {Object} error Error devuelto por la solicitud AJAX.
    */
    procesarErrorCarga(carga, error) {

        console.error(
            `Error durante la carga de ${carga.nombre}:`,
            error
        );

        // Conservar una respuesta válida del backend si existe.
        if (error?.responseJSON?.Status) {

            this.procesarRespuestaCarga(
                carga,
                error.responseJSON
            );

            return;
        }

        const mensaje =
            error?.responseJSON?.Message ||
            error?.message ||
            error?.responseText ||
            error?.statusText ||
            'No se recibió una respuesta válida del servidor.';

        const codigoHttp = error?.status
            ? `HTTP ${error.status}: `
            : '';

        carga.errores = [];

        // El servidor rechazó la solicitud por su tamaño.
        if (error?.status === 413) {

            carga.estado = ESTADOS_CARGA.ERROR;
            carga.mensaje = codigoHttp + mensaje;

            return;
        }

        // No asumir que el archivo no fue registrado.
        carga.estado = ESTADOS_CARGA.PENDIENTE_CONFIRMACION;

        carga.mensaje =
            'No fue posible confirmar la carga. ' +
            codigoHttp + mensaje;
    }

    /**
    * Abre el modal de administración de cargas multimedia.
    * Reutiliza la instancia existente de Bootstrap.
    */
    abrirModalCargas() {

        this.modalCargasMultimedia = bootstrap.Modal.getOrCreateInstance(
            $('#modalCargasMultimedia')[0]
        );

        this.modalCargasMultimedia.show();
    }

    /**
    * Obtiene el icono correspondiente al tipo multimedia
    * configurado para la extensión del archivo.
    * @param {string} nombre Nombre del archivo.
    * @returns {string} Clases CSS del icono.
    */
    obtenerIconoCarga(nombre) {
        const extension = this.obtenerExtensionArchivo(nombre);
        const configuracion = this.formatosMultimedia.get(extension);

        switch (configuracion?.idTipoArchivo) {
            case 1:
                return 'fa-solid fa-file-video video';

            case 2:
                return 'fa-solid fa-file-image imagen';

            case 3:
                return 'fa-solid fa-file-audio audio';

            default:
                return 'fa-solid fa-file text-secondary';
        }
    }

    /**
    * Genera una miniatura local del contenido multimedia.
    * Conserva el icono original cuando no es posible visualizarlo.
    * @param {Object} carga Registro de la cola de cargas.
    */
    async generarMiniaturaCarga(carga) {
        if (!(carga.archivo instanceof File)) return;

        const archivo = carga.archivo;
        const icono = this.obtenerIconoCarga(carga.nombre);

        const esImagen = icono.includes('fa-file-image');
        const esVideo = icono.includes('fa-file-video');

        if (!esImagen && !esVideo) return;

        const url = URL.createObjectURL(archivo);

        try {
            const miniatura = await this.obtenerMiniaturaMultimedia(url, esVideo);

            if (this.abandonandoModulo) return;

            const $contenedor = $(`#biblioteca-carga-${carga.id}`)
                .find('.biblioteca-carga-icono');

            if (!$contenedor.length) return;

            const $imagen = $('<img>', {
                class: 'biblioteca-carga-miniatura',
                src: miniatura,
                alt: `Vista previa de ${carga.nombre}`
            });

            $contenedor.empty().append($imagen);

        } catch (error) {
            // La miniatura es opcional y no debe impedir la carga.
            console.warn(`No se pudo generar la miniatura de ${carga.nombre}:`, error);

        } finally {
            URL.revokeObjectURL(url);
        }
    }

    /**
    * Obtiene una miniatura de una imagen o del primer fotograma de un video.
    * @param {string} url URL temporal del archivo.
    * @param {boolean} esVideo Indica si el contenido es un video.
    * @returns {Promise<string>} Miniatura en formato JPEG.
    */
    obtenerMiniaturaMultimedia(url, esVideo) {
        return new Promise((resolve, reject) => {
            const elemento = document.createElement(esVideo ? 'video' : 'img');

            // Evitar que un archivo incompatible mantenga el proceso abierto.
            const temporizador = setTimeout(() => {
                finalizar(new Error('Tiempo de previsualización agotado.'));
            }, 10000);

            const finalizar = (error, miniatura) => {
                clearTimeout(temporizador);

                elemento.onloadedmetadata = null;
                elemento.onseeked = null;
                elemento.onload = null;
                elemento.onloadeddata = null;
                elemento.onerror = null;

                elemento.removeAttribute('src');

                if (esVideo) {
                    elemento.load();
                }

                if (error) {
                    reject(error);
                } else {
                    resolve(miniatura);
                }
            };

            const capturar = () => {
                try {
                    const ancho = esVideo
                        ? elemento.videoWidth
                        : elemento.naturalWidth;

                    const alto = esVideo
                        ? elemento.videoHeight
                        : elemento.naturalHeight;

                    if (!ancho || !alto) {
                        throw new Error('Dimensiones multimedia no válidas.');
                    }

                    // Conservar la proporción y limitar la resolución.
                    const escala = Math.min(176 / ancho, 100 / alto, 1);

                    const canvas = document.createElement('canvas');

                    canvas.width = Math.max(1, Math.round(ancho * escala));
                    canvas.height = Math.max(1, Math.round(alto * escala));

                    const contexto = canvas.getContext('2d');

                    contexto.drawImage(
                        elemento,
                        0,
                        0,
                        canvas.width,
                        canvas.height
                    );

                    finalizar(null, canvas.toDataURL('image/jpeg', 0.85));

                } catch (error) {
                    finalizar(error);
                }
            };

            elemento.onerror = () => {
                finalizar(new Error('Formato no compatible con la previsualización.'));
            };

            if (esVideo) {
                elemento.muted = true;
                elemento.preload = 'auto';
                elemento.playsInline = true;

                // Seleccionar un fotograma posterior al inicio del video.
                elemento.onloadedmetadata = () => {
                    if (Number.isFinite(elemento.duration) && elemento.duration > 0) {
                        elemento.currentTime = Math.min(elemento.duration * 0.10, 10);
                    } else {
                        elemento.onloadeddata = capturar;
                    }
                };

                // Capturar cuando el video alcance la posición seleccionada.
                elemento.onseeked = capturar;

            } else {
                elemento.onload = capturar;
            }

            elemento.src = url;
        });
    }

    /**
    * Genera las tarjetas individuales de los archivos
    * incorporados a la cola de cargas multimedia.
    * Conserva las tarjetas existentes y sus estados.
    */
    renderizarListadoCargas() {

        const $listado = $('#biblioteca-cargas-listado');

        this.colaCargas.forEach(carga => {

            // Evitar duplicar tarjetas existentes.
            if ($(`#biblioteca-carga-${carga.id}`).length) {
                return;
            }

            const icono = this.obtenerIconoCarga(carga.nombre);

            const $tarjeta = $(`
                <div id="biblioteca-carga-${carga.id}"
                     class="border rounded-3 overflow-hidden">

                    <div class="p-3">

                        <div class="d-flex align-items-center gap-3">

                            <div class="biblioteca-carga-icono flex-shrink-0">
                                <i class="${icono} fs-3"></i>
                            </div>

                            <div class="flex-grow-1 overflow-hidden">

                                <div class="fw-semibold small text-break">
                                    ${this.escapeHTML(carga.nombre)}
                                </div>

                                <div class="small text-muted text-break mt-1">
                                    ${this.formatearTamano(carga.tamanioBytes)}
                                    &middot;
                                    ${this.escapeHTML(carga.ubicacion)}
                                </div>

                                <div class="carga-estado-detalle" id="biblioteca-carga-estado-${carga.id}"
                                     class="small mt-1">
                                </div>

                            </div>

                            <div id="biblioteca-carga-indicador-${carga.id}"
                                 class="flex-shrink-0">
                            </div>

                        </div>

                        <div id="biblioteca-carga-progreso-${carga.id}"
                             class="d-none mt-3">

                            <div class="progress"
                                 style="height: 6px;"
                                 role="progressbar"
                                 aria-label="Progreso de transferencia"
                                 aria-valuenow="0"
                                 aria-valuemin="0"
                                 aria-valuemax="100">

                                <div class="progress-bar bg-warning"
                                     style="width: 0%;">
                                </div>

                            </div>

                        </div>

                    </div>

                    <div id="biblioteca-carga-detalles-${carga.id}"
                         class="collapse">
                    </div>

                </div>
            `);

            $listado.append($tarjeta);
            this.actualizarTarjetaCarga(carga);

            // Generar la previsualización sin bloquear la interfaz.
            this.generarMiniaturaCarga(carga);

        });

        const total = this.colaCargas.length;

        $('#biblioteca-cargas-total').text(
            `${total} ${total === 1 ? 'archivo' : 'archivos'}`
        );
    }

    /**
    * Actualiza el estado visual de una tarjeta de carga
    * sin reconstruir el listado completo.
    * @param {Object} carga Información actual del archivo.
    */
    actualizarTarjetaCarga(carga) {

        const $estado = $(`#biblioteca-carga-estado-${carga.id}`);
        const $indicador = $(`#biblioteca-carga-indicador-${carga.id}`);
        const $progreso = $(`#biblioteca-carga-progreso-${carga.id}`);

        // Limpiar estilos e indicadores anteriores.
        $estado.removeClass('text-muted text-success text-danger text-warning');
        $indicador.empty();
        $progreso.addClass('d-none');

        let mensaje = '';
        let color = '';
        let icono = '';

        switch (carga.estado) {

            case ESTADOS_CARGA.EN_ESPERA:

                mensaje = 'En espera';
                color = 'text-muted';
                icono = 'fa-regular fa-clock';

                break;

            case ESTADOS_CARGA.TRANSFIRIENDO:

                mensaje = `Cargando archivo... ${carga.progreso}%`;
                color = 'text-warning';
                icono = 'fa-solid fa-spinner fa-spin';

                break;

            case ESTADOS_CARGA.PROCESANDO:

                mensaje = 'Validando y registrando contenido multimedia...';
                color = 'text-warning';
                icono = 'fa-solid fa-spinner fa-spin';

                break;

            case ESTADOS_CARGA.COMPLETADO:

                mensaje = 'Cargado correctamente';
                color = 'text-success';
                icono = 'fa-solid fa-circle-check';

                break;

            case ESTADOS_CARGA.RECHAZADO:

                mensaje = carga.errores.length > 0
                    ? `Rechazado · ${carga.errores.length} incumplimiento(s)`
                    : carga.mensaje || 'Archivo rechazado';

                color = 'text-danger';
                icono = 'fa-solid fa-circle-exclamation';

                break;

            case ESTADOS_CARGA.ERROR:

                mensaje = carga.mensaje || 'Error durante la carga';
                color = 'text-danger';
                icono = 'fa-solid fa-circle-xmark';

                break;

            case ESTADOS_CARGA.PENDIENTE_CONFIRMACION:

                mensaje = carga.mensaje || 'Pendiente de confirmación';
                color = 'text-warning';
                icono = 'fa-solid fa-circle-exclamation';

                break;
        }

        // Actualizar mensaje e indicador.
        $estado.addClass(color).text(mensaje);

        $indicador.append(
            $('<i>').addClass(`${icono} ${color} fs-5`)
        );

        // Mostrar progreso únicamente durante la carga y validación.
        if (carga.estado === ESTADOS_CARGA.TRANSFIRIENDO ||
            carga.estado === ESTADOS_CARGA.PROCESANDO) {

            const porcentaje = carga.estado === ESTADOS_CARGA.PROCESANDO
                ? 100
                : Math.min(100, Math.max(0, carga.progreso));

            $progreso.removeClass('d-none');

            $progreso.find('.progress-bar')
                .css('width', `${porcentaje}%`);

            $progreso.find('.progress')
                .attr('aria-valuenow', porcentaje);
        }

        // Mostrar el desplegable únicamente cuando existan detalles adicionales.
        if (Array.isArray(carga.errores) && carga.errores.length > 0) {

            this.renderizarDetallesCarga(carga);

            $indicador.append(`
            <button type="button"
                    class="biblioteca-row-action ms-2"
                    data-bs-toggle="collapse"
                    data-bs-target="#biblioteca-carga-detalles-${carga.id}"
                    aria-expanded="false"
                    aria-controls="biblioteca-carga-detalles-${carga.id}"
                    title="Ver detalles"
                    aria-label="Ver detalles">

                <i class="fa-solid fa-chevron-right"></i>

            </button>
        `);
        }
    }

    /**
    * Genera los detalles desplegables de una carga rechazada
    * o con errores durante su procesamiento.
    * @param {Object} carga Información y resultado de la carga.
    */
    renderizarDetallesCarga(carga) {

        const $detalles = $(`#biblioteca-carga-detalles-${carga.id}`);

        const errores = Array.isArray(carga.errores)
            ? carga.errores
            : [];

        // Construir el detalle de las validaciones técnicas.
        const filas = errores.map(error => `
            <tr>
                <td class="fw-semibold">
                    ${this.escapeHTML(error.Parametro)}
                </td>

                <td class="text-danger">
                    ${this.escapeHTML(error.ValorDetectado)}
                </td>

                <td>
                    ${this.escapeHTML(error.ValorPermitido)}
                </td>
            </tr>

            ${error.Motivo ? `
                <tr>
                    <td colspan="3" class="small text-muted pt-0">
                        ${this.escapeHTML(error.Motivo)}
                    </td>
                </tr>
            ` : ''}
        `).join('');

            const tabla = errores.length > 0 ? `
            <div class="table-responsive mt-3">

                <table class="table table-sm small align-middle mb-0">

                    <thead>
                        <tr>
                            <th>Parámetro</th>
                            <th>Detectado</th>
                            <th>Permitido</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${filas}
                    </tbody>

                </table>

            </div>
        ` : '';

            $detalles.html(`
            <div class="border-top bg-light p-3">

                <div class="small text-danger fw-semibold text-break">
                    ${this.escapeHTML(carga.mensaje || 'Archivo rechazado.')}
                </div>

                ${tabla}

            </div>
        `);
    }

    /**
    * Registra una carpeta cuyo contenido cambió después
    * de completar correctamente una carga multimedia.
    * @param {number} idCarpeta Identificador de la carpeta.
    */
    registrarActualizacionBiblioteca(idCarpeta) {

        if (this.abandonandoModulo) {
            return;
        }

        this.carpetasPendientesActualizar.add(idCarpeta);

        this.programarActualizacionBiblioteca();
    }

    /**
    * Agrupa las actualizaciones del explorador y consulta
    * únicamente la carpeta que se encuentra visible.
    */
    programarActualizacionBiblioteca() {

        if (this.abandonandoModulo || this.consultandoContenido || this.temporizadorActualizacion !== null || !this.carpetasPendientesActualizar.has(this.idCarpetaActual)) {

            return;
        }

        this.temporizadorActualizacion = setTimeout(async () => {

            this.temporizadorActualizacion = null;

            if (this.abandonandoModulo || this.consultandoContenido || !this.carpetasPendientesActualizar.has(this.idCarpetaActual)) {

                return;
            }

            await this.cargarContenido(this.idCarpetaActual, true);

        }, 500);
    }

    /**
    * Determina si una carga tiene un resultado definitivo
    * y puede retirarse del administrador.
    * @param {Object} carga Registro de la cola.
    * @returns {boolean} Indica si puede eliminarse del listado.
    */
    esCargaFinalizada(carga) {

        return carga.estado === ESTADOS_CARGA.COMPLETADO ||
            carga.estado === ESTADOS_CARGA.RECHAZADO ||
            carga.estado === ESTADOS_CARGA.ERROR;
    }

    /**
    * Retira las cargas finalizadas mediante una transición visual,
    * conservando las solicitudes activas y pendientes.
    */
    async limpiarCargasFinalizadas() {

        const finalizadas = this.colaCargas.filter(carga =>
            this.esCargaFinalizada(carga) &&
            !carga.eliminando
        );

        if (finalizadas.length === 0) {
            return;
        }

        const animaciones = finalizadas.map(carga => {

            carga.eliminando = true;

            const $tarjeta = $(`#biblioteca-carga-${carga.id}`);

            if (!$tarjeta.length) {
                return Promise.resolve();
            }

            return new Promise(resolve => {

                // Deslizar la tarjeta hacia la izquierda.
                $tarjeta.addClass('biblioteca-carga-eliminando');

                // Contraer suavemente el espacio de la tarjeta.
                $tarjeta.delay(250).slideUp(180, () => {

                    $tarjeta.remove();

                    resolve();
                });
            });
        });

        this.actualizarResumenCargas();

        // Esperar a que finalicen las animaciones.
        await Promise.all(animaciones);

        // Retirar únicamente los registros seleccionados.
        const ids = new Set(finalizadas.map(carga => carga.id));

        this.colaCargas = this.colaCargas.filter(carga =>
            !ids.has(carga.id)
        );

        if (this.abandonandoModulo) {
            return;
        }

        this.actualizarResumenCargas();
        this.renderizarListadoCargas();
    }

    // ========================================================
    // VISUALIZACIÓN
    // ========================================================

    /** Escapa caracteres especiales para mostrar texto seguro en HTML. */
    escapeHTML(valor) {
        return String(valor ?? '').replace(/[&<>"']/g, caracter => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[caracter]));
    }

    /** Devuelve el icono correspondiente al tipo de elemento. */
    obtenerIcono(tipo) {
        return { carpeta: 'fa-folder', video: 'fa-file-video', imagen: 'fa-file-image', audio: 'fa-file-audio' }[tipo] || 'fa-file';
    }

    /** Obtiene los elementos de la carpeta actual con sus filtros. */
    obtenerElementos() {
        const busqueda = $('#biblioteca-buscar').val().trim().toLocaleLowerCase('es');
        const tipo = $('#biblioteca-tipo').val();
        const orden = $('#biblioteca-orden').val();

        const elementos = this.elementos.filter(elemento =>
            elemento.carpeta === this.idCarpetaActual &&
            (tipo === 'todos' || elemento.tipo === tipo) &&
            elemento.nombre.toLocaleLowerCase('es').includes(busqueda)
        );

        elementos.sort((a, b) => orden === 'reciente'
            ? b.fecha.split('/').reverse().join('').localeCompare(a.fecha.split('/').reverse().join(''))
            : a.nombre.localeCompare(b.nombre, 'es'));

        return elementos;
    }

    /** Dibuja las tarjetas, la tabla y los controles de paginación. */
    renderizarContenido() {
        const elementos = this.obtenerElementos();
        const paginas = Math.max(1, Math.ceil(elementos.length / this.porPagina));
        this.pagina = Math.min(this.pagina, paginas);
        const inicio = (this.pagina - 1) * this.porPagina;
        const visibles = elementos.slice(inicio, inicio + this.porPagina);

        const $tarjetas = $('#biblioteca-tarjetas').empty();
        const $tabla = $('#biblioteca-lista-body').empty();

        visibles.forEach(elemento => {
            const nombre = this.escapeHTML(elemento.nombre);
            const tipo = this.escapeHTML(elemento.tipo);
            const icono = this.obtenerIcono(elemento.tipo);
            const seleccionado = this.seleccionado && this.seleccionado.clave === elemento.clave ? 'selected' : '';

            $tarjetas.append(`
                <div class="biblioteca-item ${seleccionado}" tabindex="0" role="button" data-id="${elemento.clave}" aria-label="${nombre}">
                    <i class="fa-solid ${icono} biblioteca-item-icon ${tipo}"></i>
                    <span class="biblioteca-item-name">${nombre}</span>
                    <span class="biblioteca-item-meta">${elemento.tipo === 'carpeta' ? 'Carpeta' : elemento.tamano}</span>
                </div>
            `);

            $tabla.append(`
                <tr class="${seleccionado}" data-id="${elemento.clave}">
                    <td><span class="biblioteca-row-name"><i class="fa-solid ${icono} ${tipo}"></i>${nombre}</span></td>
                    <td>${elemento.tipo === 'carpeta' ? 'Carpeta' : tipo.toUpperCase()}</td>
                    <td>${this.escapeHTML(elemento.tamano)}</td>
                    <td>${this.escapeHTML(elemento.fecha)}</td>
                    <td><button type="button" class="biblioteca-row-action" data-menu-id="${elemento.clave}" aria-label="Opciones de ${nombre}">
                        <i class="fa-solid fa-ellipsis"></i></button>
                    </td>
                </tr>
            `);
        });

        $('#biblioteca-total').text(`${elementos.length} elemento${elementos.length === 1 ? '' : 's'}`);
        $('#biblioteca-vacio').toggleClass('d-none', elementos.length !== 0);
        $('#biblioteca-pagination-info').text(elementos.length
            ? `Mostrando ${inicio + 1}–${Math.min(inicio + this.porPagina, elementos.length)} de ${elementos.length}`
            : 'Mostrando 0 de 0');

        this.renderizarRuta();
        this.renderizarPaginacion(paginas);
    }

    /**
    * Construye la ruta de navegación de la carpeta actual.
    * Permite regresar a cualquiera de sus niveles.
    */
    renderizarRuta() {
        const $ruta = $('#biblioteca-ruta').empty();

        // Mostrar la raíz de la Biblioteca.
        $ruta.append(`
            <button type="button"
                    class="biblioteca-crumb"
                    data-folder="0">
                <i class="fa-solid fa-house me-1"></i>Biblioteca
            </button>
        `);

        // Mostrar los niveles de carpetas.
        $.each(this.rutaCarpeta, (indice, carpeta) => {

            // La raíz ya se encuentra agregada.
            if (carpeta.nivel === 0) {
                return;
            }

            $ruta.append(`
            <i class="fa-solid fa-chevron-right biblioteca-crumb-separator"></i>
        `);

            $('<button>', {
                type: 'button',
                class: carpeta.id_carpeta === this.idCarpetaActual
                    ? 'biblioteca-crumb current'
                    : 'biblioteca-crumb',
                text: carpeta.nombre_carpeta,
                'data-folder': carpeta.id_carpeta
            }).appendTo($ruta);
        });
    }

    /** Muestra un máximo de cinco números de página. */
    renderizarPaginacion(paginas) {
        const $paginacion = $('#biblioteca-pagination').empty();
        const crear = (texto, pagina, activo, deshabilitado) => $('<button>', {
            type: 'button', text: texto, 'data-page': pagina, class: activo ? 'active' : ''
        }).prop('disabled', deshabilitado);

        $paginacion.append(crear('‹', this.pagina - 1, false, this.pagina === 1));
        const inicio = Math.max(1, Math.min(this.pagina - 2, paginas - 4));
        const fin = Math.min(paginas, inicio + 4);
        for (let pagina = inicio; pagina <= fin; pagina++) {
            $paginacion.append(crear(String(pagina), pagina, pagina === this.pagina, false));
        }
        $paginacion.append(crear('›', this.pagina + 1, false, this.pagina === paginas));
    }

    /** Cambia la presentación sin volver a consultar datos. */
    cambiarVista(vista) {
        this.vista = vista;
        $('#biblioteca-tarjetas').toggleClass('d-none', vista !== 'cards');
        $('#biblioteca-lista').toggleClass('d-none', vista !== 'table');
        $('#biblioteca-vista-tarjetas').toggleClass('active', vista === 'cards').attr('aria-pressed', vista === 'cards');
        $('#biblioteca-vista-lista').toggleClass('active', vista === 'table').attr('aria-pressed', vista === 'table');
    }

    /** Convierte el tamaño en bytes a una unidad legible. */
    formatearTamano(bytes) {
        if (bytes == null) {
            return '—';
        }

        if (bytes < 1024) {
            return `${bytes} B`;
        }

        if (bytes < 1024 ** 2) {
            return `${(bytes / 1024).toFixed(2)} KB`;
        }

        if (bytes < 1024 ** 3) {
            return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
        }

        return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
    }

    /** Convierte la fecha recibida del servidor al formato dd/MM/yyyy. */
    formatearFecha(valor) {
        if (!valor) {
            return '—';
        }

        const milisegundos = Number(valor.match(/-?\d+/)[0]);
        const fecha = new Date(milisegundos);

        return fecha.toLocaleDateString('es-MX', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    }

    // ========================================================
    // FUNCIONALIDAD VISUAL
    // ========================================================

    /**
    * Abre una carpeta y consulta su contenido.
    * @param {number} id Identificador de la carpeta.
    */
    async abrirCarpeta(id) {
        await this.cargarContenido(id);
    }

    /**
    * Selecciona un elemento mediante su clave única y actualiza su resaltado.
    * @param {string} clave Identificador único del elemento en la interfaz.
    */
    seleccionarElemento(clave) {
        this.seleccionado = this.elementos.find(
            elemento => elemento.clave === clave
        ) || null;

        this.$modulo.find('[data-id]').removeClass('selected');
        this.$modulo.find(`[data-id="${clave}"]`).addClass('selected');
    }

    /** Muestra acciones según se haya pulsado sobre un archivo, carpeta o espacio vacío. */
    mostrarMenuContextual(x, y, elemento) {
        const opciones = elemento
            ? [
                { accion: 'abrir', icono: elemento.tipo === 'carpeta' ? 'fa-folder-open' : 'fa-eye', texto: elemento.tipo === 'carpeta' ? 'Abrir' : 'Vista previa' },
                ...(elemento.tipo !== 'carpeta' ? [{ accion: 'descargar', icono: 'fa-download', texto: 'Descargar' }] : []),
                { accion: 'renombrar', icono: 'fa-pen', texto: 'Renombrar' },
                { accion: 'mover', icono: 'fa-arrow-right-arrow-left', texto: 'Mover' },
                { accion: 'papelera', icono: 'fa-trash-can', texto: 'Enviar a Papelera', peligro: true }
            ]
            : [
                { accion: 'subir', icono: 'fa-arrow-up-from-bracket', texto: 'Subir archivos' },
                { accion: 'crear', icono: 'fa-folder-plus', texto: 'Nueva carpeta' },
                { accion: 'actualizar', icono: 'fa-rotate-right', texto: 'Actualizar' },
                { accion: 'vista', icono: 'fa-border-all', texto: 'Cambiar vista' }
            ];

        const $menu = $('#biblioteca-context-menu').empty();
        opciones.forEach(opcion => {
            $('<button>', { type: 'button', 'data-action': opcion.accion, class: opcion.peligro ? 'danger' : '' })
                .append($('<i>', { class: `fa-solid ${opcion.icono}` }))
                .append($('<span>', { text: opcion.texto }))
                .appendTo($menu);
        });

        $menu.removeClass('d-none').css({ left: 0, top: 0 });
        const ancho = $menu.outerWidth();
        const alto = $menu.outerHeight();
        $menu.css({ left: Math.max(8, Math.min(x, window.innerWidth - ancho - 8)), top: Math.max(8, Math.min(y, window.innerHeight - alto - 8)) });
    }

    /** Acciones de demostración; no modifican datos reales. */
    ejecutarAccion(accion) {
        $('#biblioteca-context-menu').addClass('d-none');
        if (accion === 'crear') { this.abrirModalNuevaCarpeta(); return; }
        if (accion === 'renombrar' && this.seleccionado?.tipo === 'carpeta') { this.abrirModalRenombrarCarpeta(); return; }
        if (accion === 'subir') { $('#biblioteca-file-input').trigger('click'); return; }
        if (accion === 'actualizar') { this.cargarContenido(); return; }
        if (accion === 'vista') { this.cambiarVista(this.vista === 'cards' ? 'table' : 'cards'); return; }
        if (accion === 'abrir' && this.seleccionado?.tipo === 'carpeta') { this.abrirCarpeta(this.seleccionado.id); return; }

        const nombre = this.seleccionado?.nombre || 'esta carpeta';
        const mensajes = {
            abrir: `La vista previa de «${nombre}» se implementará al integrar archivos reales.`,
            descargar: `La descarga de «${nombre}» se implementará con archivos reales.`,
            renombrar: `Renombrar «${nombre}» estará disponible al integrar el servidor.`,
            mover: `Mover «${nombre}» estará disponible al integrar el servidor.`,
            papelera: `Enviar «${nombre}» a Papelera requerirá confirmación y conexión al servidor.`
        };
        if (mensajes[accion]) {
            this.mostrarAviso(mensajes[accion]);
        }
    }

    /** Informa claramente qué operaciones todavía son demostrativas. */
    mostrarAviso(mensaje) {
        if (typeof Alerts !== 'undefined' && typeof Alerts.info === 'function') {
            Alerts.info(mensaje, 'Vista preliminar');
        } else {
            alert(mensaje);
        }
    }

    /**
    * Abre el modal de creación de carpetas y muestra
    * la ubicación actual dentro de la Biblioteca Multimedia.
    */
    abrirModalNuevaCarpeta() {

        if (this.creandoCarpeta || this.consultandoContenido) {
            return;
        }

        // Conservar la ubicación donde se creará la carpeta.
        this.idCarpetaPadreNueva = this.idCarpetaActual;

        // Construir la ruta de navegación actual.
        const niveles = this.rutaCarpeta.filter(carpeta => carpeta.nivel !== 0).map(carpeta => carpeta.nombre_carpeta);

        const ubicacion = ['Biblioteca', ...niveles].join(' / ');

        // Preparar el formulario.
        $('#nueva-carpeta-ubicacion').text(ubicacion);
        $('#nueva-carpeta-nombre').val('');
        $('#nueva-carpeta-error').addClass('d-none').text('');

        // Obtener la instancia del modal.
        this.modalNuevaCarpeta = bootstrap.Modal.getOrCreateInstance(
            $('#modalNuevaCarpeta')[0]
        );

        this.modalNuevaCarpeta.show();
    }

    /**
    * Abre el modal de renombrado con el nombre actual
    * y la ubicación de la carpeta seleccionada.
    */
    abrirModalRenombrarCarpeta() {

        if (this.renombrandoCarpeta ||
            this.creandoCarpeta ||
            this.consultandoContenido ||
            this.seleccionado?.tipo !== 'carpeta') {
            return;
        }

        // Conservar el identificador de la carpeta seleccionada.
        this.idCarpetaRenombrar = Number(this.seleccionado.id);

        // Construir la ruta de la ubicación actual.
        const niveles = this.rutaCarpeta
            .filter(carpeta => carpeta.nivel !== 0)
            .map(carpeta => carpeta.nombre_carpeta);

        const ubicacion = ['Biblioteca', ...niveles].join(' / ');

        // Preparar los datos del formulario.
        $('#renombrar-carpeta-ubicacion').text(ubicacion);
        $('#renombrar-carpeta-nombre').val(this.seleccionado.nombre);
        $('#renombrar-carpeta-error').addClass('d-none').text('');

        // Obtener la instancia del modal.
        this.modalRenombrarCarpeta = bootstrap.Modal.getOrCreateInstance(
            $('#modalRenombrarCarpeta')[0]
        );

        this.modalRenombrarCarpeta.show();
    }


    // ========================================================
    // EVENTOS
    // ========================================================

    /** Registra eventos jQuery para navegación, vistas y acciones del explorador. */
    registrarEventos() {

        // ========================================================
        // CICLO DE VIDA DEL MÓDULO
        // ========================================================

        // Cancelar las cargas al abandonar la página.
        $(window).on('pagehide.bibliotecaMultimedia', () => {

            this.cancelarCargasModulo();
        });

        // Reinicializar el módulo si el navegador restaura
        // la página desde su caché de navegación.
        $(window).on('pageshow.bibliotecaMultimedia', e => {

            if (e.originalEvent?.persisted &&
                this.abandonandoModulo) {

                window.location.reload();
            }
        });

        // ========================================================
        // VISTAS, FILTROS Y PAGINACIÓN
        // ========================================================

        $('#biblioteca-vista-tarjetas').on('click', () => {
            this.cambiarVista('cards');
        });

        $('#biblioteca-vista-lista').on('click', () => {
            this.cambiarVista('table');
        });

        $('#biblioteca-buscar, #biblioteca-tipo, #biblioteca-orden').on('input change', () => {
            this.pagina = 1;
            this.renderizarContenido();
        });

        $('#biblioteca-page-size').on('change', e => {
            this.porPagina = Number($(e.currentTarget).val());
            this.pagina = 1;
            this.renderizarContenido();
        });

        $('#biblioteca-pagination').on('click', '[data-page]', e => {
            this.pagina = Number($(e.currentTarget).attr('data-page'));
            this.renderizarContenido();
        });

        $('#biblioteca-ruta').on('click', '[data-folder]', e => {
            this.abrirCarpeta(Number($(e.currentTarget).attr('data-folder')));
        });

        // ========================================================
        // BARRA DE HERRAMIENTAS
        // ========================================================

        $('#biblioteca-actualizar').on('click', () => this.ejecutarAccion('actualizar'));
        $('#biblioteca-subir').on('click', () => this.ejecutarAccion('subir'));
        $('#biblioteca-nueva-carpeta').on('click', () => this.ejecutarAccion('crear'));
        $('#biblioteca-papelera').on('click', () => {
            this.mostrarAviso('La vista de Papelera se integrará posteriormente.');
        });

        // ========================================================
        // SELECCIÓN Y NAVEGACIÓN
        // ========================================================

        /** Selecciona elementos y permite abrir carpetas con un toque en móvil. */
        this.$modulo.on('click', '.biblioteca-item, #biblioteca-lista-body tr', e => {

            if ($(e.target).closest('.biblioteca-row-action').length) {
                return;
            }

            const clave = $(e.currentTarget).attr('data-id');
            const elemento = this.elementos.find(item => item.clave === clave);

            // En dispositivos táctiles, un toque abre la carpeta.
            if (window.matchMedia('(pointer: coarse)').matches && elemento?.tipo === 'carpeta') {
                this.abrirCarpeta(elemento.id);
                return;
            }

            this.seleccionarElemento(clave);
        });

        /** Abre una carpeta o la vista previa de un archivo. */
        this.$modulo.on('dblclick', '.biblioteca-item, #biblioteca-lista-body tr', e => {

            if ($(e.target).closest('.biblioteca-row-action').length) {
                return;
            }

            const clave = $(e.currentTarget).attr('data-id');
            const elemento = this.elementos.find(item => item.clave === clave);

            if (elemento?.tipo === 'carpeta') {
                this.abrirCarpeta(elemento.id);
            } else if (elemento) {
                this.seleccionarElemento(clave);
                this.ejecutarAccion('abrir');
            }
        });

        this.$modulo.on('keydown', '.biblioteca-item', e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                $(e.currentTarget).trigger('dblclick');
            }
        });

        // ========================================================
        // MENÚ CONTEXTUAL
        // ========================================================

        /** Abre el menú contextual del elemento seleccionado o del espacio vacío. */
        $('#biblioteca-explorador').on('contextmenu', e => {
            e.preventDefault();

            const $elemento = $(e.target).closest('[data-id]');
            const clave = $elemento.attr('data-id');

            const elemento = $elemento.length
                ? this.elementos.find(item => item.clave === clave)
                : null;

            this.seleccionado = elemento || null;
            this.renderizarContenido();
            this.mostrarMenuContextual(e.clientX, e.clientY, elemento);
        });

        /** Abre el menú de acciones de un elemento en la vista de lista. */
        this.$modulo.on('click', '[data-menu-id]', e => {
            e.stopPropagation();

            const clave = $(e.currentTarget).attr('data-menu-id');
            const elemento = this.elementos.find(item => item.clave === clave);
            const posicion = $(e.currentTarget).offset();
            const ancho = $(e.currentTarget).outerWidth();
            const alto = $(e.currentTarget).outerHeight();

            this.seleccionarElemento(clave);

            this.mostrarMenuContextual(
                posicion.left + ancho - $(window).scrollLeft(),
                posicion.top + alto - $(window).scrollTop(),
                elemento
            );
        });

        $('#biblioteca-context-menu').on('click', '[data-action]', e => {
            this.ejecutarAccion($(e.currentTarget).attr('data-action'));
        });

        $(document).on('click', e => {
            if (!$(e.target).closest('#biblioteca-context-menu, [data-menu-id]').length) {
                $('#biblioteca-context-menu').addClass('d-none');
            }
        });

        $(document).on('keydown', e => {
            if (e.key === 'Escape') {
                $('#biblioteca-context-menu').addClass('d-none');
            }
        });

        // ========================================================
        // ARRASTRAR Y SOLTAR ARCHIVOS
        // ========================================================

        const $explorador = $('#biblioteca-explorador');

        $explorador.on('dragenter', e => {
            e.preventDefault();
            this.arrastres++;
            $('#biblioteca-drop').removeClass('d-none');
        });

        $explorador.on('dragover', e => {
            e.preventDefault();
        });

        $explorador.on('dragleave', e => {
            e.preventDefault();
            this.arrastres = Math.max(0, this.arrastres - 1);

            if (!this.arrastres) {
                $('#biblioteca-drop').addClass('d-none');
            }
        });

        $explorador.on('drop', e => {
            e.preventDefault();

            this.arrastres = 0;
            $('#biblioteca-drop').addClass('d-none');

            const archivos = e.originalEvent.dataTransfer?.files;

            if (archivos?.length) {
                this.agregarArchivosCola(archivos);
            }
        });

        $('#biblioteca-file-input').on('change', e => {

            const archivos = $(e.currentTarget).prop('files');

            if (archivos?.length) {
                this.agregarArchivosCola(archivos);
            }

            // Permitir seleccionar nuevamente el mismo archivo.
            $(e.currentTarget).val('');
        });

        // ========================================================
        // MODAL NUEVA CARPETA
        // ========================================================

        // Registrar la carpeta mediante el botón o la tecla Enter.
        $('#formNuevaCarpeta').on('submit', async e => {
            e.preventDefault();
            await this.crearCarpeta();
        });

        // Colocar el foco automáticamente al abrir el modal.
        $('#modalNuevaCarpeta').on('shown.bs.modal', () => {
            $('#nueva-carpeta-nombre').trigger('focus');
        });

        // Limpiar el mensaje de error al modificar el nombre.
        $('#nueva-carpeta-nombre').on('input', () => {
            $('#nueva-carpeta-error').addClass('d-none').text('');
        });

        // Impedir cerrar el modal mientras se registra la carpeta.
        $('#modalNuevaCarpeta').on('hide.bs.modal', e => {
            if (this.creandoCarpeta &&
                $('#btnConfirmarNuevaCarpeta').prop('disabled')) {
                e.preventDefault();
            }
        });

        // ========================================================
        // MODAL RENOMBRAR CARPETA
        // ========================================================

        // Guardar el nuevo nombre mediante el formulario.
        $('#formRenombrarCarpeta').on('submit', async e => {
            e.preventDefault();
            await this.renombrarCarpeta();
        });

        // Seleccionar automáticamente el nombre actual.
        $('#modalRenombrarCarpeta').on('shown.bs.modal', () => {
            $('#renombrar-carpeta-nombre')
                .trigger('focus')
                .trigger('select');
        });

        // Limpiar el mensaje de error al modificar el nombre.
        $('#renombrar-carpeta-nombre').on('input', () => {
            $('#renombrar-carpeta-error').addClass('d-none').text('');
        });

        // Evitar cerrar el modal mientras se guarda el cambio.
        $('#modalRenombrarCarpeta').on('hide.bs.modal', e => {

            if (this.renombrandoCarpeta &&
                $('#btnConfirmarRenombrarCarpeta').prop('disabled')) {
                e.preventDefault();
            }
        });

        // Limpiar los resultados definitivos del administrador de cargas.
        $('#biblioteca-limpiar-cargas').on('click', () => {
            this.limpiarCargasFinalizadas();
        });
    }
}

const BibliotecaMultimediaCs = new BibliotecaMultimedia();

$(document).ready(async function () {
    await BibliotecaMultimediaCs.init();
});
