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

        // Control de actualización periódica de la Biblioteca Multimedia.
        this.autoRefreshTimer = null;
        this.autoRefreshIntervalo = 20000;

        this.modalVistaPreviaMultimedia = null;

        this.renombrandoArchivo = false;
        this.archivoRenombrar = null;
        this.modalRenombrarArchivo = null;

        this.elementoMover = null;
        this.modalMoverElemento = null;
        this.rutaDestinoMover = [];
        this.operacionMoverActiva = false;

        // Control de búsquedas globales.
        this.temporizadorBusqueda = null;
        this.solicitudBusqueda = null;
        this.busquedaGlobal = false;
        this.limiteBusquedaAlcanzado = false;
    }

    /** Inicializa el explorador y registra sus eventos. */
    async init() {
        this.registrarEventos();

        await this.obtenerFormatosMultimedia();
        await this.cargarContenido();

        // Automatizacion de refresh a pantalla
        this.iniciarActualizacionAutomatica();
    }

    // ========================================================
    // ACCESO A DATOS
    // ========================================================

    /**
    * Obtiene los filtros seleccionados para la búsqueda global.
    * Los filtros sin selección se envían como NULL.
    * @returns {Object} Parámetros de búsqueda.
    */
    obtenerFiltrosBusqueda() {

        const busqueda = $('#biblioteca-buscar').val().trim();
        const tipo = $('#biblioteca-tipo').val();

        const tiposArchivo = {
            video: 1,
            imagen: 2,
            audio: 3
        };

        return {
            busqueda: busqueda || null,
            id_tipo_elemento: tipo === 'carpeta' ? 1 : null,
            id_tipo_archivo: tiposArchivo[tipo] ?? null,
            id_formato_archivo: null
        };
    }

    /**
    * Consulta el contenido de una carpeta o realiza una búsqueda global.
    * Conserva la navegación, selección y actualización automática.
    * @param {number} id Identificador de la carpeta.
    * @param {boolean} silencioso Actualización en segundo plano.
    * @param {boolean} navegar Fuerza la navegación normal.
    */
    async cargarContenido(id = this.idCarpetaActual, silencioso = false, navegar = false) {

        if (this.consultandoContenido || this.abandonandoModulo) {
            return;
        }

        const filtros = this.obtenerFiltrosBusqueda();
        const buscar = !navegar && (
            filtros.busqueda !== null ||
            filtros.id_tipo_elemento !== null ||
            filtros.id_tipo_archivo !== null
        );

        this.consultandoContenido = true;
        this.navegandoCarpeta = !silencioso && !buscar;

        const actualizacionPendiente = this.carpetasPendientesActualizar.delete(id);
        let consultaExitosa = false;

        try {
            if (!silencioso) {
                Loading();
            }

            // Seleccionar el endpoint según el modo de consulta.
            const solicitud = $.ajax({
                url: this.$modulo.attr(buscar ? 'BuscarContenidoBiblioteca' : 'ObtenerContenidoBiblioteca'),
                type: 'GET',
                dataType: 'json',
                cache: false,
                data: buscar ? filtros : { id_carpeta: id === 0 ? null : id }
            });

            if (buscar) {
                this.solicitudBusqueda = solicitud;
            }

            const response = await solicitud;

            if (this.abandonandoModulo) {
                return;
            }

            // Descartar respuestas cuyos filtros ya cambiaron.
            if (!navegar && JSON.stringify(filtros) !== JSON.stringify(this.obtenerFiltrosBusqueda())) {
                return;
            }

            if (response.Status !== 'OK') {
                Alerts.error(response.Message, 'Error al consultar la biblioteca');
                return;
            }

            // Conservar la ubicación durante las búsquedas globales.
            const ruta = buscar || silencioso ? this.rutaCarpeta : await this.obtenerRutaCarpeta(id);

            if (ruta === null || this.abandonandoModulo) {
                return;
            }

            if (!navegar && JSON.stringify(filtros) !== JSON.stringify(this.obtenerFiltrosBusqueda())) {
                return;
            }

            const claveSeleccionada = silencioso ? this.seleccionado?.clave : null;

            // Adaptar los registros a la estructura del explorador.
            const elementosActualizados = response.Data.map(item => ({
                id: item.id_elemento,
                clave: `${item.tipo_elemento}_${item.id_elemento}`,
                carpeta: item.id_carpeta_padre ?? 0,
                nombre: item.nombre,
                tipo: item.tipo_elemento === 'CARPETA' ? 'carpeta' : item.tipo_archivo.toLowerCase(),
                tamano: this.formatearTamano(item.tamanio_bytes),
                fecha: this.formatearFecha(item.fecha_modificacion ?? item.fecha_creacion),
                rutaLogica: item.ruta_logica ?? null
            }));

            const limiteAlcanzado = buscar && response.LimiteAlcanzado === true;

            // Evitar reconstrucciones innecesarias del explorador.
            if (silencioso && this.busquedaGlobal === buscar && this.limiteBusquedaAlcanzado === limiteAlcanzado && JSON.stringify(this.elementos) === JSON.stringify(elementosActualizados)) {
                consultaExitosa = true;
                return;
            }

            this.elementos = elementosActualizados;
            this.rutaCarpeta = ruta;
            this.busquedaGlobal = buscar;
            this.limiteBusquedaAlcanzado = limiteAlcanzado;

            if (!silencioso) {
                // Limpiar filtros al navegar hacia una carpeta.
                if (navegar || this.idCarpetaActual !== id) {
                    $('#biblioteca-buscar').val('');
                    $('#biblioteca-tipo').val('todos');
                }

                this.pagina = 1;
                this.seleccionado = null;
            } else {
                this.seleccionado = this.elementos.find(item => item.clave === claveSeleccionada) || null;
            }

            this.idCarpetaActual = id;
            this.renderizarContenido();
            consultaExitosa = true;

        } catch (error) {
            if (this.abandonandoModulo || error?.statusText === 'abort') {
                return;
            }

            const mensaje = error?.responseJSON?.Message || error?.message || `HTTP ${error?.status || 0}: ${error?.statusText || 'Sin respuesta del servidor'}`;

            console.error('Error técnico al consultar la biblioteca:', error);
            Alerts.error(mensaje, 'Error al consultar la biblioteca');

        } finally {
            this.solicitudBusqueda = null;
            this.consultandoContenido = false;
            this.navegandoCarpeta = false;

            if (!silencioso) {
                StopLoading();
            }

            if (!this.abandonandoModulo) {
                if (!consultaExitosa && actualizacionPendiente) {
                    this.carpetasPendientesActualizar.add(id);
                }

                if (consultaExitosa) {
                    this.programarActualizacionBiblioteca();
                }
            }
        }
    }

    /**
    * Agrupa los cambios de filtros para evitar consultas
    * innecesarias al servidor por cada carácter escrito.
    */
    programarBusqueda() {
        clearTimeout(this.temporizadorBusqueda);

        this.temporizadorBusqueda = setTimeout(async () => {
            this.temporizadorBusqueda = null;

            if (this.abandonandoModulo) {
                return;
            }

            if (this.consultandoContenido) {
                this.programarBusqueda();
                return;
            }

            await this.cargarContenido();
        }, 400);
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

            console.error('Error técnico al crear carpeta:', error);

            this.mostrarErrorNuevaCarpeta(
                error.responseJSON?.Message ||
                error.message ||
                `HTTP ${error.status || 0}: ${error.statusText || 'Sin respuesta del servidor'}`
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

            console.error('Error técnico al renombrar carpeta:', error);

            this.mostrarErrorRenombrarCarpeta(
                error.responseJSON?.Message ||
                error.message ||
                `HTTP ${error.status || 0}: ${error.statusText || 'Sin respuesta del servidor'}`
            );

        } finally {

            // Liberar el control de la operación.
            this.renombrandoCarpeta = false;

            $('#formRenombrarCarpeta').find(':input').prop('disabled', false);
            $('#modalRenombrarCarpeta .btn-close').prop('disabled', false);
        }
    }

    /**
    * Abre el modal de renombrado conservando la extensión original.
    * @param {Object} elemento Archivo multimedia seleccionado.
    */
    abrirModalRenombrarArchivo(elemento) {

        if (this.abandonandoModulo || this.renombrandoArchivo || !elemento || elemento.tipo === 'carpeta') {
            return;
        }

        const posicion = elemento.nombre.lastIndexOf('.');

        if (posicion <= 0 || posicion === elemento.nombre.length - 1) {
            Alerts.error('El archivo no tiene una extensión válida.');
            return;
        }

        const nombre = elemento.nombre.substring(0, posicion);
        const extension = elemento.nombre.substring(posicion);

        // Conservar únicamente los datos necesarios para la operación.
        this.archivoRenombrar = {
            id: elemento.id,
            carpeta: elemento.carpeta,
            nombre: elemento.nombre,
            extension: extension
        };


        $('#renombrar-archivo-ubicacion').text(this.obtenerUbicacionElemento(elemento));
        
        // Mostrar el nombre y el icono del archivo.
        $('#renombrar-archivo-actual').text(elemento.nombre);

        $('#renombrar-archivo-icono').attr('class', `fa-solid ${this.obtenerIcono(elemento.tipo)} text-warning me-2`);

        $('#renombrar-archivo-nombre').val(nombre).attr('maxlength', 255 - extension.length);

        $('#renombrar-archivo-extension').text(extension);

        $('#renombrar-archivo-error').addClass('d-none').text('');

        $('#btnConfirmarRenombrarArchivo').prop('disabled', true);

        this.modalRenombrarArchivo = bootstrap.Modal.getOrCreateInstance(document.getElementById('modalRenombrarArchivo')
        );

        this.modalRenombrarArchivo.show();
    }

    /**
    * Valida localmente el nuevo nombre del archivo multimedia.
    * @returns {string} Mensaje de validación o cadena vacía si es válido.
    */
    validarNombreArchivo() {

        const archivo = this.archivoRenombrar;

        if (!archivo || !Number.isSafeInteger(archivo.id) || archivo.id <= 0) {
            return 'El identificador del archivo no es válido.';
        }

        const nombre = $('#renombrar-archivo-nombre').val().trim();

        if (!nombre) {
            return 'El nombre del archivo es obligatorio.';
        }

        if (/[\\/:*?"<>|\x00-\x1F]/.test(nombre)) {
            return 'El nombre contiene caracteres no permitidos.';
        }

        if (nombre.endsWith('.')) {
            return 'El nombre no puede terminar con un punto.';
        }

        const nuevoNombre = nombre + archivo.extension;

        if (nuevoNombre.length > 255) {
            return 'El nombre completo no puede exceder 255 caracteres.';
        }

        const nombreComparacion = nuevoNombre.toLocaleLowerCase('es');

        if (nombreComparacion === archivo.nombre.toLocaleLowerCase('es')) {
            return 'El nuevo nombre es igual al nombre actual.';
        }

        // Validar duplicados utilizando el contenido disponible localmente.
        const duplicado = this.elementos.some(elemento =>
            elemento.tipo !== 'carpeta' &&
            elemento.id !== archivo.id &&
            elemento.carpeta === archivo.carpeta &&
            elemento.nombre.toLocaleLowerCase('es') === nombreComparacion
        );

        if (duplicado) {
            return 'Ya existe un archivo con ese nombre en la carpeta.';
        }

        return '';
    }

    /**
    * Muestra el mensaje de error dentro del modal de renombrado.
    * @param {string} mensaje Mensaje de validación o del servidor.
    */
    mostrarErrorRenombrarArchivo(mensaje) {

        const mensajeLimpio = String(mensaje ?? '').replace(/^(?:Error:\s*)+/i, '').trim();
        $('#renombrar-archivo-error').text(mensajeLimpio).toggleClass('d-none', !mensajeLimpio);
    }

    /**
    * Guarda el nuevo nombre mediante el Controller.
    * Evita solicitudes simultáneas y mantiene el modal abierto
    * cuando ocurre un error.
    */
    async renombrarArchivo() {

        if (this.abandonandoModulo || this.renombrandoArchivo || this.renombrandoCarpeta || this.creandoCarpeta || this.consultandoContenido) {
            return;
        }

        // Validar nuevamente antes de consumir recursos del servidor.
        const errorValidacion = this.validarNombreArchivo();

        if (errorValidacion) {
            this.mostrarErrorRenombrarArchivo(errorValidacion);
            return;
        }

        const archivo = this.archivoRenombrar;

        const nuevoNombre = $('#renombrar-archivo-nombre').val().trim() + archivo.extension;

        const url = this.$modulo.attr('RenombrarArchivo');

        if (!url) {
            this.mostrarErrorRenombrarArchivo(
                'No se encontró la URL de renombrado.'
            );
            return;
        }

        this.renombrandoArchivo = true;

        this.mostrarErrorRenombrarArchivo('');

        // Bloquear el formulario durante la solicitud.
        $('#formRenombrarArchivo').find(':input').prop('disabled', true);

        try {

            const response = await $.ajax({
                url: url,
                type: 'POST',
                dataType: 'json',
                data: {
                    id_archivo: archivo.id,
                    nuevo_nombre: nuevoNombre
                }
            });

            if (this.abandonandoModulo) {
                return;
            }

            if (response.Status !== 'OK') {
                this.mostrarErrorRenombrarArchivo(response.Message);
                return;
            }

            this.renombrandoArchivo = false;

            this.modalRenombrarArchivo.hide();

            // Reutilizar el mecanismo existente de actualización.
            this.registrarActualizacionBiblioteca(archivo.carpeta);

        } catch (error) {

            if (!this.abandonandoModulo) {

                console.error('Error técnico al renombrar archivo:', error);

                this.mostrarErrorRenombrarArchivo(
                    error.responseJSON?.Message ||
                    error.message ||
                    `HTTP ${error.status || 0}: ${error.statusText || 'Sin respuesta del servidor'}`
                );
            }

        } finally {

            this.renombrandoArchivo = false;

            if (!this.abandonandoModulo) {

                $('#formRenombrarArchivo')
                    .find(':input')
                    .prop('disabled', false);

                $('#btnConfirmarRenombrarArchivo').prop(
                    'disabled',
                    !this.archivoRenombrar || !!this.validarNombreArchivo()
                );
            }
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
                Alerts.error(response.Message);
                return;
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

            console.error('Error técnico al consultar formatos multimedia:', error);

            const mensaje = error.responseJSON?.Message ||
                error.message ||
                `HTTP ${error.status || 0}: ${error.statusText || 'Sin respuesta del servidor'}`;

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

        // Cancelar el temporizador de búsqueda pendiente.
        clearTimeout(this.temporizadorBusqueda);
        this.temporizadorBusqueda = null;

        // Cancelar la solicitud de búsqueda activa.
        if (this.solicitudBusqueda) {
            this.solicitudBusqueda.abort();
            this.solicitudBusqueda = null;
        }

        this.elementoMover = null;
        this.rutaDestinoMover = [];

        if (this.modalMoverElemento) {
            this.modalMoverElemento.dispose();
            this.modalMoverElemento = null;
        }

        this.archivoRenombrar = null;

        if (this.modalRenombrarArchivo) {
            this.modalRenombrarArchivo.dispose();
            this.modalRenombrarArchivo = null;
        }

        this.liberarVistaPrevia();

        // Detener la actualización periódica de la biblioteca.
        this.detenerActualizacionAutomatica();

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

    /**
     * Abre el selector de destino para un archivo o carpeta.
     * @param {Object} elemento Elemento seleccionado.
     */
    async abrirModalMoverElemento(elemento) {

        if (this.abandonandoModulo || this.operacionMoverActiva ||
            this.consultandoContenido || !elemento) {
            return;
        }

        this.elementoMover = { ...elemento };

        this.rutaDestinoMover = [
            { id: 0, nombre: 'Biblioteca' }
        ];

        $('#mover-elemento-origen').text(this.obtenerUbicacionElemento(elemento));

        $('#mover-elemento-nombre').text(elemento.nombre);

        $('#mover-elemento-icono').attr('class', `fa-solid ${this.obtenerIcono(elemento.tipo)} text-warning me-2`
        );

        this.modalMoverElemento = bootstrap.Modal.getOrCreateInstance(document.getElementById('modalMoverElemento'));

        this.modalMoverElemento.show();

        await this.cargarDestinoMover();
    }

    /**
     * Consulta el destino seleccionado y valida si admite el movimiento.
     */
    async cargarDestinoMover() {

        if (this.abandonandoModulo || this.operacionMoverActiva ||
            !this.elementoMover) {
            return;
        }

        const elemento = this.elementoMover;
        const destino = this.rutaDestinoMover[this.rutaDestinoMover.length - 1];

        const $listado = $('#mover-elemento-carpetas');
        const $confirmar = $('#btnConfirmarMoverElemento');
        const $regresar = $('#mover-elemento-regresar');

        this.operacionMoverActiva = true;

        $confirmar.prop('disabled', true);
        $regresar.prop('disabled', true);

        this.mostrarErrorMoverElemento('');

        $('#mover-elemento-destino').text(
            this.rutaDestinoMover.map(item => item.nombre).join(' / ')
        );

        $listado.html(`
            <div class="text-center text-muted p-3">
                <span class="spinner-border spinner-border-sm me-2"></span>
                Consultando carpetas...
            </div>
        `);

        try {

            const response = await $.ajax({
                url: this.$modulo.attr('ObtenerContenidoBiblioteca'),
                type: 'GET',
                dataType: 'json',
                cache: false,
                data: {
                    id_carpeta: destino.id === 0 ? null : destino.id
                }
            });

            if (this.abandonandoModulo) {
                return;
            }

            if (response.Status !== 'OK') {
                $listado.empty();
                this.mostrarErrorMoverElemento(response.Message);
                return;
            }

            $listado.empty();

            const esCarpeta = elemento.tipo === 'carpeta';

            // Mostrar únicamente carpetas disponibles como destino.
            const carpetas = response.Data.filter(item => item.tipo_elemento === 'CARPETA' && !(esCarpeta && Number(item.id_elemento) === Number(elemento.id))
            );

            for (const carpeta of carpetas) {

                $('<button>', {
                    type: 'button',
                    class: 'list-group-item list-group-item-action d-flex align-items-center gap-2'
                })
                    .attr('data-id', carpeta.id_elemento)
                    .append('<i class="fa-solid fa-folder text-warning"></i>')
                    .append($('<span>', {
                        class: 'flex-grow-1 text-break',
                        text: carpeta.nombre
                    }))
                    .append('<i class="fa-solid fa-chevron-right small text-muted"></i>')
                    .appendTo($listado);
            }

            if (carpetas.length === 0) {
                $listado.html(`
                <div class="text-center text-muted p-3 small">
                    No hay subcarpetas disponibles.
                </div>
            `);
            }

            // Impedir movimientos hacia la ubicación actual.
            if (Number(elemento.carpeta) === destino.id) {
                this.mostrarErrorMoverElemento(
                    'El elemento ya se encuentra en esta ubicación.'
                );
                return;
            }

            // Validar duplicados antes de solicitar el movimiento.
            const duplicado = response.Data.some(item => item.tipo_elemento === (esCarpeta ? 'CARPETA' : 'ARCHIVO') &&
                item.nombre.toLowerCase() === elemento.nombre.toLowerCase()
            );

            if (duplicado) {
                this.mostrarErrorMoverElemento(
                    'Ya existe un elemento con ese nombre en esta ubicación.'
                );
                return;
            }

            $confirmar.prop('disabled', false);

        } catch (error) {

            if (!this.abandonandoModulo) {

                $listado.empty();

                console.error('Error al consultar carpeta destino:', error);

                this.mostrarErrorMoverElemento(
                    error.responseJSON?.Message ||
                    error.message ||
                    `HTTP ${error.status || 0}: ${error.statusText || 'Sin respuesta del servidor'}`
                );
            }

        } finally {

            this.operacionMoverActiva = false;

            if (!this.abandonandoModulo) {
                $regresar.prop('disabled', this.rutaDestinoMover.length <= 1);
            }
        }
    }

    /**
     * Registra el movimiento y actualiza el explorador.
     */
    async moverElemento() {

        if (this.abandonandoModulo || this.operacionMoverActiva || !this.elementoMover || $('#btnConfirmarMoverElemento').prop('disabled')) {
            return;
        }

        const elemento = this.elementoMover;
        const destino = this.rutaDestinoMover[this.rutaDestinoMover.length - 1];

        this.operacionMoverActiva = true;

        $('#formMoverElemento').find(':input').prop('disabled', true);

        this.mostrarErrorMoverElemento('');
                
        try {

            const response = await $.ajax({
                url: this.$modulo.attr('MoverElemento'),
                type: 'POST',
                dataType: 'json',
                data: {
                    id_elemento: elemento.id,
                    tipo_elemento: elemento.tipo === 'carpeta' ? 'CARPETA' : 'ARCHIVO',
                    id_carpeta_destino: destino.id === 0 ? null : destino.id
                }
            });

            if (this.abandonandoModulo) {
                return;
            }

            if (response.Status !== 'OK') {
                this.mostrarErrorMoverElemento(response.Message);
                return;
            }

            this.operacionMoverActiva = false;

            this.modalMoverElemento.hide();

            // Reutilizar el mecanismo de actualización existente.
            this.registrarActualizacionBiblioteca(Number(elemento.carpeta));

        } catch (error) {

            if (!this.abandonandoModulo) {

                console.error('Error al mover elemento:', error);

                this.mostrarErrorMoverElemento(
                    error.responseJSON?.Message ||
                    error.message ||
                    `HTTP ${error.status || 0}: ${error.statusText || 'Sin respuesta del servidor'}`
                );
            }

        } finally {

            this.operacionMoverActiva = false;

            if (!this.abandonandoModulo) {

                $('#formMoverElemento').find(':input').prop('disabled', false);

                $('#mover-elemento-regresar').prop(
                    'disabled',
                    this.rutaDestinoMover.length <= 1
                );
            }
        }
    }

    /**
     * Muestra el mensaje de error dentro del modal.
     * @param {string} mensaje Mensaje de validación o del servidor.
     */
    mostrarErrorMoverElemento(mensaje) {
        const mensajeLimpio = String(mensaje ?? '').replace(/^(?:Error:\s*)+/i, '').trim();
        $('#mover-elemento-error').text(mensajeLimpio).toggleClass('d-none', !mensajeLimpio);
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

        // Procesar los rechazos de negocio sin generar errores en consola.
        if (error?.responseJSON?.Status === 'RECHAZADO') {

            this.procesarRespuestaCarga(carga, error.responseJSON);

            return;
        }

        // Registrar los fallos técnicos para diagnóstico.
        console.error(
            `Error durante la carga de ${carga.nombre}:`,
            error
        );

        // Conservar una respuesta válida del backend si existe.
        if (error?.responseJSON?.Status) {

            this.procesarRespuestaCarga(carga, error.responseJSON);

            return;
        }

        const mensaje =
            error?.responseJSON?.Message ||
            error?.message ||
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
    * Ordena visualmente una tarjeta según su estado de carga.
    * No modifica el orden real de procesamiento de la cola.
    * @param {Object} carga Información actual del archivo.
    */
    ordenarTarjetaCarga(carga) {
        const $tarjeta = $(`#biblioteca-carga-${carga.id}`);

        if (!$tarjeta.length || $tarjeta.attr('data-estado') === carga.estado) {
            return;
        }

        const prioridades = {
            [ESTADOS_CARGA.TRANSFIRIENDO]: 1,
            [ESTADOS_CARGA.PROCESANDO]: 1,
            [ESTADOS_CARGA.EN_ESPERA]: 2,
            [ESTADOS_CARGA.COMPLETADO]: 3,
            [ESTADOS_CARGA.PENDIENTE_CONFIRMACION]: 4,
            [ESTADOS_CARGA.RECHAZADO]: 4,
            [ESTADOS_CARGA.ERROR]: 4
        };

        const prioridad = prioridades[carga.estado] ?? 4;
        const prioridadAnterior = Number($tarjeta.attr('data-prioridad'));

        $tarjeta.attr({
            'data-estado': carga.estado,
            'data-prioridad': prioridad
        });

        // Conservar la posición si no cambia la prioridad.
        if (prioridadAnterior === prioridad) {
            return;
        }

        const $listado = $('#biblioteca-cargas-listado');
        const $destino = $listado.children().not($tarjeta).filter(function () {
            return Number($(this).attr('data-prioridad')) >= prioridad;
        }).first();

        if ($destino.length) {
            $tarjeta.insertBefore($destino);
        } else {
            $listado.append($tarjeta);
        }
    }

    /**
    * Actualiza el estado visual de una tarjeta de carga
    * sin reconstruir el listado completo.
    * @param {Object} carga Información actual del archivo.
    */
    actualizarTarjetaCarga(carga) {

        this.ordenarTarjetaCarga(carga);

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
    * Registra una actualización pendiente de la biblioteca.
    * @param {number} idCarpeta Identificador de la carpeta modificada.
    */
    registrarActualizacionBiblioteca(idCarpeta) {
        if (this.abandonandoModulo) {
            return;
        }

        this.carpetasPendientesActualizar.add(this.busquedaGlobal ? this.idCarpetaActual : idCarpeta);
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
    * Detiene el temporizador de actualización periódica
    * de la Biblioteca Multimedia.
    */
    detenerActualizacionAutomatica() {

        if (this.autoRefreshTimer !== null) {

            clearTimeout(this.autoRefreshTimer);

            this.autoRefreshTimer = null;
        }
    }

    /**
    * Actualiza periódicamente el contenido de la carpeta actual.
    * Conserva la navegación, filtros, paginación y selección.
    * Evita consultas innecesarias durante otras operaciones.
    */
    iniciarActualizacionAutomatica() {

        this.detenerActualizacionAutomatica();

        if (this.abandonandoModulo) {
            return;
        }

        const actualizar = async () => {

            this.autoRefreshTimer = null;

            if (this.abandonandoModulo) {
                return;
            }

            try {

                // Evitar actualizaciones durante otras operaciones.
                if (document.hidden || this.consultandoContenido || this.creandoCarpeta ||
                    this.renombrandoCarpeta || this.temporizadorActualizacion !== null ||
                    this.temporizadorBusqueda !== null || $('.modal.show').length > 0) {
                    return;
                }

                // Actualizar silenciosamente la ubicación actual.
                await this.cargarContenido(this.idCarpetaActual, true);

            } catch (error) {
                const mensaje = error?.responseJSON?.Message || error?.message || `HTTP ${error?.status || 0}: ${error?.statusText || 'Sin respuesta del servidor'}`;

                console.error('Error durante la actualización automática de la biblioteca:', error);
                Alerts.error(mensaje, 'Error al actualizar la biblioteca');

            } finally {

                // Programar la siguiente consulta únicamente
                // si el usuario permanece dentro del módulo.
                if (!this.abandonandoModulo) {

                    this.autoRefreshTimer = setTimeout(actualizar, this.autoRefreshIntervalo);
                }
            }
        };

        this.autoRefreshTimer = setTimeout(actualizar, this.autoRefreshIntervalo);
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

    /**
    * Abre la vista previa del archivo multimedia seleccionado.
    * Crea únicamente el reproductor requerido para su tipo.
    * @param {Object} elemento Archivo seleccionado.
    */
    abrirVistaPrevia(elemento) {

        if (this.abandonandoModulo || !elemento) {
            return;
        }

        const tiposPermitidos = ['imagen', 'video', 'audio'];

        if (!tiposPermitidos.includes(elemento.tipo)) {
            return;
        }

        const modal = document.getElementById('modalVistaPreviaMultimedia');

        // Evitar aperturas duplicadas.
        if (modal.classList.contains('show')) {
            return;
        }

        // Liberar cualquier reproductor anterior.
        this.liberarVistaPrevia();

        const url = this.$modulo.attr('ObtenerVistaPreviaMultimedia');

        const ruta = `${url}?id_archivo=${encodeURIComponent(elemento.id)}`;

        // Mostrar la información disponible en el explorador.
        $('#vista-previa-nombre').text(elemento.nombre);

        $('#vista-previa-tipo').text(elemento.tipo.toUpperCase());

        $('#vista-previa-tamano').text(elemento.tamano);

        $('#vista-previa-cargando').removeClass('d-none');

        const $contenedor = $('#vista-previa-contenido');

        let reproductor;

        switch (elemento.tipo) {

            case 'imagen':

                reproductor = document.createElement('img');

                reproductor.className = 'biblioteca-preview-media';
                reproductor.alt = elemento.nombre;
                reproductor.decoding = 'async';
                reproductor.draggable = false;

                $contenedor.append(reproductor);

                break;

            case 'video':

                reproductor = document.createElement('video');

                reproductor.className = 'biblioteca-preview-media';
                reproductor.controls = true;
                reproductor.autoplay = false;
                reproductor.preload = 'metadata';
                reproductor.playsInline = true;

                $contenedor.append(reproductor);

                break;

            case 'audio':

                reproductor = document.createElement('audio');

                reproductor.controls = true;
                reproductor.autoplay = false;
                reproductor.preload = 'metadata';

                const $audio = $(`
                    <div class="biblioteca-preview-audio">

                        <div class="biblioteca-preview-audio-icon">
                            <i class="fa-solid fa-music"></i>
                        </div>

                        <div class="mb-3 text-white-50">
                            Archivo de audio
                        </div>

                    </div>
                `);

                $audio.append(reproductor);

                $contenedor.append($audio);

                break;
        }

        // Ocultar el indicador cuando el contenido esté disponible.
        const eventoCarga = elemento.tipo === 'imagen' ? 'load' : 'loadedmetadata';

        $(reproductor).one(eventoCarga, () => {
            $('#vista-previa-cargando').addClass('d-none');
        });

        // Gestionar errores sin realizar reintentos automáticos.
        $(reproductor).one('error', () => {

            const detalle = reproductor.error?.message ||
                'El navegador no pudo cargar el archivo multimedia.';

            const codigo = reproductor.error?.code;

            const mensaje = codigo
                ? `${detalle} Código: ${codigo}.`
                : detalle;

            console.error(
                'Error durante la vista previa:',
                elemento.id,
                mensaje
            );

            this.liberarVistaPrevia();

            $('#vista-previa-error-mensaje').text(mensaje);

            $('#vista-previa-error').removeClass('d-none');

        });

        // Reutilizar la instancia del modal Bootstrap.
        this.modalVistaPreviaMultimedia = bootstrap.Modal.getOrCreateInstance(modal);

        this.modalVistaPreviaMultimedia.show();

        // Iniciar la solicitud únicamente al abrir la vista previa.
        reproductor.src = ruta;
    }

    /**
    * Detiene la reproducción, cancela la carga del contenido
    * y elimina los elementos multimedia de la vista previa.
    * Puede ejecutarse varias veces de forma segura.
    */
    liberarVistaPrevia() {

        const $contenedor = $('#vista-previa-contenido');

        $contenedor.find('video, audio, img').each((_, elemento) => {

            // Eliminar eventos antes de cancelar la transferencia.
            $(elemento).off();

            if (elemento instanceof HTMLMediaElement) {

                // Detener inmediatamente la reproducción.
                elemento.pause();

                // Eliminar la referencia al archivo original.
                elemento.removeAttribute('src');

                // Reiniciar el reproductor y cancelar la carga pendiente.
                elemento.load();

            } else {

                // Cancelar la carga pendiente de la imagen.
                elemento.removeAttribute('src');
            }

            // Eliminar el elemento del DOM.
            elemento.remove();
        });

        // Eliminar cualquier contenedor visual restante.
        $contenedor.empty();

        $('#vista-previa-cargando').addClass('d-none');

        $('#vista-previa-error').addClass('d-none');

        $('#vista-previa-error-mensaje').text('');
    }

    /**
     * Inicia la descarga del archivo multimedia original utilizando
     * el administrador de descargas nativo del navegador.
     * @param {Object} elemento Archivo multimedia seleccionado.
     */
    descargarArchivo(elemento) {
        if (this.abandonandoModulo) {
            return;
        }

        if (!elemento || elemento.tipo === 'carpeta' || !elemento.id) {
            Alerts.error('Debe seleccionar un archivo multimedia válido.');
            return;
        }

        const url = this.$modulo.attr('DescargarArchivoMultimedia');

        if (!url) {
            Alerts.error('No se encontró la URL de descarga multimedia.');
            return;
        }

        const enlace = document.createElement('a');

        enlace.href = `${url}?id_archivo=${encodeURIComponent(elemento.id)}`;
        enlace.target = '_blank';
        enlace.rel = 'noopener noreferrer';

        try {
            document.body.appendChild(enlace);
            enlace.click();
        } finally {
            enlace.remove();
        }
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

    /**
    * Obtiene la ubicación real de un archivo o carpeta.
    * @param {Object} elemento Elemento de la biblioteca.
    * @returns {string} Ruta de la carpeta contenedora.
    */
    obtenerUbicacionElemento(elemento) {
        if (elemento?.rutaLogica != null) {
            const niveles = elemento.rutaLogica.split('/');
            niveles.pop();

            return ['Biblioteca', ...niveles].join('/');
        }

        const niveles = this.rutaCarpeta.filter(carpeta => carpeta.nivel !== 0).map(carpeta => carpeta.nombre_carpeta);

        return ['Biblioteca', ...niveles].join('/');
    }

    /** Obtiene los elementos aplicando el ordenamiento seleccionado. */
    obtenerElementos() {

        const orden = $('#biblioteca-orden').val();
        const elementos = [...this.elementos];

        elementos.sort((a, b) => orden === 'reciente'
            ? b.fecha.split('/').reverse().join('').localeCompare(
                a.fecha.split('/').reverse().join('')
            )
            : a.nombre.localeCompare(b.nombre, 'es'));

        return elementos;
    }

    /**
    * Construye la representación visual de un elemento del explorador.
    * Las imágenes y videos utilizan miniaturas persistentes.
    * Las carpetas y audios conservan su icono correspondiente.
    * @param {Object} elemento Elemento de la biblioteca.
    * @param {boolean} esTarjeta Indica si corresponde a la vista de tarjetas.
    * @returns {string} Representación HTML del elemento.
    */
    obtenerRepresentacionElemento(elemento, esTarjeta) {

        const tipo = this.escapeHTML(elemento.tipo);
        const icono = this.obtenerIcono(elemento.tipo);
        const claseIcono = esTarjeta ? 'biblioteca-item-icon' : '';

        const iconoHTML = `
            <i class="fa-solid ${icono} ${claseIcono} ${tipo}"></i>
        `;

        // Las carpetas y audios no requieren miniaturas.
        if (elemento.tipo !== 'imagen' && elemento.tipo !== 'video') {
            return iconoHTML;
        }

        const url = this.$modulo.attr('ObtenerMiniaturaMultimedia');

        const ruta = this.escapeHTML(
            `${url}?id_archivo=${encodeURIComponent(elemento.id)}`
        );

        return `
            <span class="biblioteca-miniatura-contenedor">
                ${iconoHTML}

                <img class="biblioteca-miniatura d-none"
                     data-src="${ruta}"
                     loading="lazy"
                     decoding="async"
                     draggable="false"
                     alt="">
            </span>
        `;
    }

    /**
    * Activa la carga diferida de miniaturas únicamente
    * en la presentación actual del explorador.
    */
    cargarMiniaturasVisibles() {

        if (this.abandonandoModulo) {
            return;
        }

        const $contenedor = this.vista === 'cards'
            ? $('#biblioteca-tarjetas')
            : $('#biblioteca-lista-body');

        $contenedor.find('.biblioteca-miniatura[data-src]').each((_, imagen) => {

            const $imagen = $(imagen);
            const $icono = $imagen.siblings('i');
            const ruta = $imagen.attr('data-src');

            // Mostrar la miniatura cuando termine de cargar.
            $imagen.one('load', () => {

                $icono.addClass('d-none');
                $imagen.removeClass('biblioteca-miniatura-pendiente');
            });

            // Conservar el icono original si ocurre un error.
            $imagen.one('error', () => {

                $imagen.addClass('d-none');
                $icono.removeClass('d-none');

                console.warn(
                    'No fue posible recuperar la miniatura:',
                    ruta
                );
            });

            // Mantener el espacio reservado durante la descarga.
            $imagen
                .addClass('biblioteca-miniatura-pendiente')
                .removeClass('d-none')
                .removeAttr('data-src')
                .attr('src', ruta);
        });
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

            const ubicacion = this.busquedaGlobal ? this.escapeHTML(this.obtenerUbicacionElemento(elemento)) : '';

            const seleccionado =
                this.seleccionado &&
                    this.seleccionado.clave === elemento.clave
                    ? 'selected'
                    : '';

            $tarjetas.append(`
                <div class="biblioteca-item ${seleccionado}"
                     tabindex="0"
                     role="button"
                     data-id="${elemento.clave}"
                     aria-label="${nombre}">

                    ${this.obtenerRepresentacionElemento(elemento, true)}

                    <span class="biblioteca-item-name">${nombre}</span>

                    <span class="biblioteca-item-meta">
                        ${elemento.tipo === 'carpeta' ? 'Carpeta' : elemento.tamano}
                    </span>
                    ${ubicacion ? `
                        <span class="d-block contenedor-ubicacion-file text-muted text-truncate w-100 overflow-hidden" title="${ubicacion}">
                            ${ubicacion}
                        </span>
                    ` : ''}
                </div>
            `);

            $tabla.append(`
                <tr class="${seleccionado}" data-id="${elemento.clave}">

                    <td>
                        <span class="biblioteca-row-name">
                            ${this.obtenerRepresentacionElemento(elemento, false)}
                            ${nombre}
                        </span>
                        ${ubicacion ? `<div class="small text-muted text-break">${ubicacion}</div>` : ''}
                    </td>       

                    <td>${elemento.tipo === 'carpeta' ? 'Carpeta' : tipo.toUpperCase()}</td>

                    <td>${this.escapeHTML(elemento.tamano)}</td>

                    <td>${this.escapeHTML(elemento.fecha)}</td>

                    <td>
                        <button type="button"
                                class="biblioteca-row-action"
                                data-menu-id="${elemento.clave}"
                                aria-label="Opciones de ${nombre}">

                            <i class="fa-solid fa-ellipsis"></i>
                        </button>
                    </td>
                </tr>
            `);
        });

        $('#biblioteca-total').text( this.limiteBusquedaAlcanzado
                ? `${elementos.length} elementos (límite de búsqueda)`
                : `${elementos.length} elemento${elementos.length === 1 ? '' : 's'}`
        );

        $('#biblioteca-vacio').toggleClass(
            'd-none',
            elementos.length !== 0
        );

        $('#biblioteca-pagination-info').text(elementos.length
            ? `Mostrando ${inicio + 1}–${Math.min(inicio + this.porPagina, elementos.length)} de ${elementos.length}`
            : 'Mostrando 0 de 0');

        this.renderizarRuta();
        this.renderizarPaginacion(paginas);

        // Cargar miniaturas únicamente en la vista activa.
        this.cargarMiniaturasVisibles();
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

        // Identificar el modo de búsqueda global.
        if (this.busquedaGlobal) {
            $ruta.append(`
                <span class="small text-muted ms-2">
                    <i class="fa-solid fa-magnifying-glass me-1"></i>
                    Resultados de búsqueda global
                </span>
            `);
        }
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

        $('#biblioteca-tarjetas')
            .toggleClass('d-none', vista !== 'cards');

        $('#biblioteca-lista')
            .toggleClass('d-none', vista !== 'table');

        $('#biblioteca-vista-tarjetas')
            .toggleClass('active', vista === 'cards')
            .attr('aria-pressed', vista === 'cards');

        $('#biblioteca-vista-lista')
            .toggleClass('active', vista === 'table')
            .attr('aria-pressed', vista === 'table');

        // Activar las miniaturas de la presentación seleccionada.
        this.cargarMiniaturasVisibles();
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
    * Abre una carpeta y finaliza el modo de búsqueda global.
    * @param {number} id Identificador de la carpeta.
    */
    async abrirCarpeta(id) {
        if (this.consultandoContenido || this.abandonandoModulo) {
            return;
        }

        clearTimeout(this.temporizadorBusqueda);
        this.temporizadorBusqueda = null;

        await this.cargarContenido(id, false, true);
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
        if (accion === 'abrir' && this.seleccionado) { this.abrirVistaPrevia(this.seleccionado); return; }
        if (accion === 'descargar') { this.descargarArchivo(this.seleccionado); return; }
        if (accion === 'renombrar' && this.seleccionado) { this.abrirModalRenombrarArchivo(this.seleccionado); return; }
        if (accion === 'mover' && this.seleccionado) { this.abrirModalMoverElemento(this.seleccionado); return; }

        const nombre = this.seleccionado?.nombre || 'esta carpeta';
        const mensajes = {            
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

        const ubicacion = this.obtenerUbicacionElemento(this.seleccionado);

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

        // Búsqueda y filtrado global mediante SQL Server.
        $('#biblioteca-buscar').on('input', () => {
            this.programarBusqueda();
        });

        $('#biblioteca-tipo').on('change', () => {
            this.programarBusqueda();
        });

        // Ordenamiento local sin consultar nuevamente al servidor.
        $('#biblioteca-orden').on('change', () => {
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
            if (this.creandoCarpeta && $('#btnConfirmarNuevaCarpeta').prop('disabled')) {
                e.preventDefault();
                return;
            }

            // Retirar el foco antes de ocultar el modal.
            if (e.currentTarget.contains(document.activeElement)) {
                document.activeElement.blur();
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

        // Evitar cerrar el modal mientras se guarda el cambio.
        $('#modalRenombrarCarpeta').on('hide.bs.modal', e => {
            if (this.renombrandoCarpeta && $('#btnConfirmarRenombrarCarpeta').prop('disabled')) {
                e.preventDefault();
                return;
            }

            // Retirar el foco antes de ocultar el modal.
            if (e.currentTarget.contains(document.activeElement)) {
                document.activeElement.blur();
            }
        });

        // Evitar cerrar el modal mientras se guarda el cambio.
        $('#modalRenombrarCarpeta').on('hide.bs.modal', e => {

            if (this.renombrandoCarpeta &&
                $('#btnConfirmarRenombrarCarpeta').prop('disabled')) {
                e.preventDefault();
            }
        });


        // ========================================================
        // MODAL CARGAS DE CONTENIDO
        // ========================================================
        // Limpiar los resultados definitivos del administrador de cargas.
        $('#biblioteca-limpiar-cargas').on('click', () => {
            this.limpiarCargasFinalizadas();
        });

        // Retirar el foco antes de ocultar el modal.
        $('#modalCargasMultimedia').on('hide.bs.modal', e => {
            if (e.currentTarget.contains(document.activeElement)) {
                document.activeElement.blur();
            }
        });

        // ========================================================
        // MODAL VER CONTENIDO
        // ========================================================
        // Liberar inmediatamente los recursos al cerrar la vista previa.
        $('#modalVistaPreviaMultimedia').on('hide.bs.modal', function () {

            // Retirar el foco antes de ocultar el modal.
            if (this.contains(document.activeElement)) {
                document.activeElement.blur();
            }

            BibliotecaMultimediaCs.liberarVistaPrevia();

        });

        // ========================================================
        // MODAL RENOMBRAR ARCHIVO
        // ========================================================

        // Validar el nombre mientras el usuario escribe.
        $('#renombrar-archivo-nombre').on('input', () => {

            const mensaje = this.validarNombreArchivo();

            this.mostrarErrorRenombrarArchivo(mensaje);

            $('#btnConfirmarRenombrarArchivo').prop(
                'disabled',
                this.renombrandoArchivo || !!mensaje
            );
        });

        // Guardar el nuevo nombre.
        $('#formRenombrarArchivo').on('submit', async e => {

            e.preventDefault();

            await this.renombrarArchivo();
        });

        // Seleccionar automáticamente el nombre editable.
        $('#modalRenombrarArchivo').on('shown.bs.modal', () => {

            $('#renombrar-archivo-nombre')
                .trigger('focus')
                .trigger('select');
        });

        // Impedir el cierre mientras se guarda el archivo.
        $('#modalRenombrarArchivo').on('hide.bs.modal', e => {

            if (this.renombrandoArchivo) {
                e.preventDefault();
                return;
            }

            // Evitar advertencias de accesibilidad al cerrar.
            if (e.currentTarget.contains(document.activeElement)) {
                document.activeElement.blur();
            }
        });

        // Liberar los datos temporales al cerrar el modal.
        $('#modalRenombrarArchivo').on('hidden.bs.modal', () => {

            this.archivoRenombrar = null;

            $('#formRenombrarArchivo')[0].reset();

            $('#renombrar-archivo-actual').text('');
            $('#renombrar-archivo-extension').text('');

            this.mostrarErrorRenombrarArchivo('');

            $('#btnConfirmarRenombrarArchivo').prop('disabled', true);
        });

        // ========================================================
        // MOVIMIENTO DE ARCHIVOS Y CARPETAS
        // ========================================================

        // Navegar hacia una subcarpeta.
        $('#mover-elemento-carpetas').on('click', 'button[data-id]', async (e) => {

            if (this.operacionMoverActiva || !this.elementoMover) {
                return;
            }

            const $boton = $(e.currentTarget);

            this.rutaDestinoMover.push({
                id: Number($boton.attr('data-id')),
                nombre: $boton.find('span').text()
            });

            await this.cargarDestinoMover();
        });

        // Regresar a la carpeta padre.
        $('#mover-elemento-regresar').on('click', async () => {

            if (this.operacionMoverActiva || this.rutaDestinoMover.length <= 1) {
                return;
            }

            this.rutaDestinoMover.pop();

            await this.cargarDestinoMover();
        });

        // Confirmar movimiento.
        $('#formMoverElemento').on('submit', async (e) => {

            e.preventDefault();

            await this.moverElemento();
        });

        // Impedir el cierre durante una operación activa.
        $('#modalMoverElemento').on('hide.bs.modal', (e) => {

            if (this.operacionMoverActiva) {
                e.preventDefault();
                return;
            }

            if (e.currentTarget.contains(document.activeElement)) {
                document.activeElement.blur();
            }
        });

        // Liberar los datos temporales al cerrar el modal.
        $('#modalMoverElemento').on('hidden.bs.modal', () => {

            this.elementoMover = null;
            this.rutaDestinoMover = [];

            $('#mover-elemento-carpetas').empty();
            $('#mover-elemento-nombre').empty();
            $('#mover-elemento-origen').empty();
            $('#mover-elemento-destino').empty();
            $('#btnConfirmarMoverElemento').prop('disabled', true);

            this.mostrarErrorMoverElemento('');
        });
    }
}

const BibliotecaMultimediaCs = new BibliotecaMultimedia();

$(document).ready(async function () {
    await BibliotecaMultimediaCs.init();
});
