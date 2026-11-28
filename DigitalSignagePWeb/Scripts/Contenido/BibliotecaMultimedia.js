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

    }

    /** Inicializa el explorador y registra sus eventos. */
    async init() {
        this.registrarEventos();
        await this.cargarContenido();
    }

    // ========================================================
    // ACCESO A DATOS
    // ========================================================

    /**
    * Consulta el contenido y la ruta de navegación de una carpeta.
    * Actualiza el explorador únicamente si ambas consultas son exitosas.
    * @param {number} id Identificador de la carpeta.
    * 0 representa la raíz. Por defecto utiliza la ubicación actual.
    */
    async cargarContenido(id = this.idCarpetaActual) {
        // Evitar consultas simultáneas.
        if (this.consultandoContenido) {
            return;
        }

        this.consultandoContenido = true;
        try {
            Loading();

            const response = await $.ajax({
                url: this.$modulo.attr('ObtenerContenidoBiblioteca'),
                type: 'GET',
                dataType: 'json',
                data: {
                    id_carpeta: id === 0 ? null : id
                }
            });

            // Validar la respuesta del servidor.
            if (response.Status !== 'OK') {
                Alerts.error(response.Message, 'Error');
                return;
            }

            // Consultar y validar los niveles de navegación.
            const ruta = await this.obtenerRutaCarpeta(id);

            if (ruta === null) {
                return;
            }

            // Adaptar los registros a la estructura del explorador.
            this.elementos = response.Data.map(item => ({
                id: item.id_elemento,
                clave: `${item.tipo_elemento}_${item.id_elemento}`,
                carpeta: item.id_carpeta_padre ?? 0,
                nombre: item.nombre,
                tipo: item.tipo_elemento === 'CARPETA'
                    ? 'carpeta'
                    : item.tipo_archivo.toLowerCase(),
                tamano: this.formatearTamano(item.tamanio_bytes),
                fecha: this.formatearFecha(item.fecha_modificacion ?? item.fecha_creacion)
            }));

            // Almacenar la ruta de navegación.
            this.rutaCarpeta = ruta;
            // Limpiar la búsqueda únicamente al cambiar de ubicación.
            if (this.idCarpetaActual !== id) {
                $('#biblioteca-buscar').val('');
            }
            // Actualizar la ubicación únicamente si las consultas fueron exitosas.
            this.idCarpetaActual = id;
            this.pagina = 1;
            this.seleccionado = null;

            this.renderizarContenido();

        } catch (error) {
            Alerts.error(
                error.responseJSON?.Message ||
                error.message ||
                error.responseText ||
                error.statusText,
                'Error al consultar la biblioteca'
            );
        } finally {
            // Liberar el control de consulta.
            this.consultandoContenido = false;
            StopLoading();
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
                this.mostrarAviso(`Se detectaron ${archivos.length} archivo(s). La carga real se integrará posteriormente.`);
            }
        });

        $('#biblioteca-file-input').on('change', e => {
            const archivos = $(e.currentTarget).prop('files');

            if (archivos?.length) {
                this.mostrarAviso(`Se seleccionaron ${archivos.length} archivo(s). La carga real se integrará posteriormente.`);
            }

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
    }
}

const BibliotecaMultimediaCs = new BibliotecaMultimedia();

$(document).ready(async function () {
    await BibliotecaMultimediaCs.init();
});
