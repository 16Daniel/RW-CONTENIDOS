class PlaylistSelector {

    constructor(modulo) {

        this.modulo = modulo;
        this.idCarpetaActual = null;
        this.contenido = [];
        this.seleccionados = new Map();
        this.searchTimeout = null;
        this.solicitudContenido = null;
        this.modalSelector = null;
        this.solicitudRuta = null;

    }

    async init() {

        this.modalSelector = bootstrap.Modal.getOrCreateInstance(
            document.getElementById('modalSelectorMultimedia')
        );

        this.registrarEventos();

    }

    /**
    * Registra los eventos del selector multimedia.
    */
    registrarEventos() {

        $('#btnAgregarVideosPlaylist').on('click', async (e) => {
            if ($(e.currentTarget).prop('disabled')) {
                return;
            }
            await this.abrirSelector();

        });

        // Navegar hacia una carpeta.
        $('#playlistSelectorContenido').on('click', '.playlist-selector-folder', async (e) => {

                const $boton = $(e.currentTarget);

                if ($boton.prop('disabled')) {
                    return;
                }

                const idCarpeta = Number($boton.attr('data-id-carpeta'));

                if (!Number.isSafeInteger(idCarpeta) || idCarpeta <= 0) {

                    Alerts.error(
                        'El identificador de la carpeta no es válido.',
                        'Biblioteca Multimedia'
                    );
                    return;
                }
                await this.cargarContenido(idCarpeta);

            }
        );

        // Regresar a la raíz de la biblioteca.
        $('#btnSelectorRaiz').on('click', async (e) => {

            if ($(e.currentTarget).prop('disabled')) {
                return;
            }
            await this.cargarContenido(null);

        });

        // Navegar hacia cualquier nivel superior.
        $('#playlistSelectorBreadcrumb').on('click', '[data-id-carpeta]', async (e) => {

                const $boton = $(e.currentTarget);
                if ($boton.prop('disabled')) {
                    return;
                }
                const idCarpeta = Number($boton.attr('data-id-carpeta'));
                if (!Number.isSafeInteger(idCarpeta) || idCarpeta <= 0) {
                    return;
                }
                await this.cargarContenido(idCarpeta);

        });

        // Búsqueda de videos con debounce.
        $('#txtBuscarVideoSelector').on('input', (e) => {

            clearTimeout(this.searchTimeout);

            if (this.solicitudContenido) {
                this.solicitudContenido.abort();
                this.solicitudContenido = null;
            }

            const busqueda = $(e.currentTarget).val().trim();

            this.searchTimeout = setTimeout(async () => {

                if (busqueda.length === 0) {
                    await this.cargarContenido(this.idCarpetaActual);
                    return;
                }

                await this.buscarVideos(busqueda);

            }, 350);

        });

        // Liberar solicitudes pendientes al cerrar el selector.
        $('#modalSelectorMultimedia').on('hide.bs.modal', () => {

            clearTimeout(this.searchTimeout);

            this.searchTimeout = null;

            if (this.solicitudContenido) {
                this.solicitudContenido.abort();
                this.solicitudContenido = null;
            }

            if (this.solicitudRuta) {
                this.solicitudRuta.abort();
                this.solicitudRuta = null;
            }

            $(document.activeElement).blur();

        });

        // Seleccionar o deseleccionar un video.
        $('#playlistSelectorContenido').on(
            'change',
            '.playlist-selector-checkbox',
            (e) => {

                const $checkbox = $(e.currentTarget);

                if ($checkbox.prop('disabled')) {
                    return;
                }

                const $elemento = $checkbox.closest('.playlist-selector-video');

                const idArchivo = $elemento.attr('data-id-archivo');

                const video = this.contenido.find(
                    item => String(item.id_elemento) === idArchivo
                );

                if (!video) {
                    $checkbox.prop('checked', false);
                    return;
                }

                if ($checkbox.prop('checked')) {

                    this.seleccionados.set(idArchivo, video);

                } else {

                    this.seleccionados.delete(idArchivo);

                }

                $elemento.toggleClass(
                    'selected',
                    this.seleccionados.has(idArchivo)
                );

                this.renderizarSeleccionados();

            }
        );

        // Retirar un video de la selección.
        $('#playlistSelectorSeleccionados').on('click', '[data-action="retirar"]', (e) => {

                if ($(e.currentTarget).prop('disabled')) {
                    return;
                }

                const idArchivo = $(e.currentTarget).closest('[data-id-archivo]').attr('data-id-archivo');
                this.seleccionados.delete(idArchivo);
                this.sincronizarSeleccion();
                this.renderizarSeleccionados();

        });

        // Limpiar todos los videos seleccionados.
        $('#btnLimpiarSeleccion').on('click', (e) => {

            if ($(e.currentTarget).prop('disabled')) {
                return;
            }

            this.seleccionados.clear();

            this.sincronizarSeleccion();
            this.renderizarSeleccionados();

        });

        // Reproducir videos desde la biblioteca o la selección.
        $('#playlistSelectorContenido, #playlistSelectorSeleccionados').on('click', '[data-action="reproducir"]', (e) => {

                const $boton = $(e.currentTarget);

                if ($boton.prop('disabled')) {
                    return;
                }

                const idArchivo = $boton.closest('[data-id-archivo]').attr('data-id-archivo');

                const video = this.contenido.find(item => String(item.id_elemento) === idArchivo && String(item.tipo_archivo || '').toUpperCase() === 'VIDEO' ) || this.seleccionados.get(idArchivo);

                if (!video) {

                    Alerts.error('No se encontró la información del video.', 'Vista previa multimedia');
                    return;

                }

                this.modulo.reproducirVideo(video, true);

            }
        );

        // Incorporar los videos seleccionados al editor.
        $('#btnConfirmarVideosPlaylist').on('click', (e) => {

            if ($(e.currentTarget).prop('disabled')) {
                return;
            }
            this.confirmarSeleccion();

        });

        // Liberar recursos cuando el selector se cierre definitivamente.
        $('#modalSelectorMultimedia').on('hidden.bs.modal', () => {

            // Conservar la información durante la vista previa.
            if (this.modulo.regresarAlSelector) {
                return;
            }
            this.contenido = [];
            this.seleccionados.clear();
            this.idCarpetaActual = null;
            $('#playlistSelectorContenido').empty();
            $('#playlistSelectorSeleccionados').empty();
            $('#txtBuscarVideoSelector').val('');
            this.renderizarRuta([]);
            this.actualizarResumenSeleccion();

        });
    }

    /**
    * Inicializa el selector y consulta la biblioteca desde su raíz.
    */
    async abrirSelector() {

        if (this.solicitudContenido) {
            return;
        }

        this.idCarpetaActual = null;
        this.contenido = [];
        this.seleccionados.clear();
        this.actualizarResumenSeleccion();

        $('#txtBuscarVideoSelector').val('');
        $('#playlistSelectorContenido').empty();
        $('#playlistSelectorSeleccionados').empty();
        $('#playlistSelectorEmpty').removeClass('d-none');

        this.renderizarRuta([]);
        this.modalSelector.show();

        await this.cargarContenido();

    }

    // ======================================================
    // CONSULTAS AL SERVIDOR
    // ======================================================

    /**
    * Consulta el contenido actualizado de una carpeta.
    * @param {number|null} idCarpeta Identificador de la carpeta.
    * NULL representa la raíz de la biblioteca.
    */
    async cargarContenido(idCarpeta = null) {

        clearTimeout(this.searchTimeout);
        this.searchTimeout = null;
        $('#txtBuscarVideoSelector').val('');

        if (this.solicitudContenido) {
            this.solicitudContenido.abort();
        }

        const solicitud = $.ajax({
            url: this.modulo.$modulo.attr('ObtenerContenidoBiblioteca'),
            type: 'GET',
            dataType: 'json',
            cache: false,
            data: {
                id_carpeta: idCarpeta
            }
        });

        this.solicitudContenido = solicitud;

        try {

            const response = await solicitud;

            if (this.solicitudContenido !== solicitud) {
                return;
            }

            if (response.Status !== 'OK') {
                throw new Error(response.Message);
            }

            if (!Array.isArray(response.Data)) {
                throw new Error(
                    'La respuesta de la Biblioteca Multimedia no es válida.'
                );
            }

            this.idCarpetaActual = idCarpeta;

            // Mostrar únicamente carpetas y archivos de video.
            this.contenido = response.Data.filter(item => item.tipo_elemento === 'CARPETA' || String(item.tipo_archivo || '').toUpperCase() === 'VIDEO' );

            // Renderizar contenido de las carpetas y videos para la seleccion de contenido
            this.renderizarContenido();
            await this.cargarRutaCarpeta(idCarpeta);

        } catch (error) {

            if (error.statusText === 'abort') {
                return;
            }
            const mensaje = Alerts.obtenerMensajeError(error).replace(/^(?:Error:\s*)+/i, '').trim();
            Alerts.error(mensaje, 'Biblioteca Multimedia');

        } finally {

            if (this.solicitudContenido === solicitud) {
                this.solicitudContenido = null;
            }

        }

    }

    /**
    * Consulta la jerarquía actualizada de la carpeta.
    * @param {number|null} idCarpeta Identificador de la carpeta.
    */
    async cargarRutaCarpeta(idCarpeta) {

        if (this.solicitudRuta) {
            this.solicitudRuta.abort();
            this.solicitudRuta = null;
        }

        // La raíz no requiere una consulta adicional.
        this.renderizarRuta([]);

        if (idCarpeta === null) {
            return;
        }

        const solicitud = $.ajax({
            url: this.modulo.$modulo.attr('ObtenerRutaCarpeta'),
            type: 'GET',
            dataType: 'json',
            cache: false,
            data: {
                id_carpeta: idCarpeta
            }
        });

        this.solicitudRuta = solicitud;

        try {

            const response = await solicitud;

            if (this.solicitudRuta !== solicitud || this.idCarpetaActual !== idCarpeta) {
                return;
            }

            if (response.Status !== 'OK') {
                throw new Error(response.Message);
            }

            if (!Array.isArray(response.Data)) {
                throw new Error('La ruta de navegación no es válida.');
            }

            this.renderizarRuta(response.Data);

        } catch (error) {

            if (error.statusText === 'abort' || this.solicitudRuta !== solicitud) {
                return;
            }

            const mensaje = Alerts.obtenerMensajeError(error).replace(/^(?:Error:\s*)+/i, '').trim();
            Alerts.error(mensaje, 'Ruta de navegación');

        } finally {

            if (this.solicitudRuta === solicitud) {
                this.solicitudRuta = null;
            }

        }

    }

    /**
    * Busca videos disponibles en toda la Biblioteca Multimedia.
    * @param {string} busqueda Texto que se desea localizar.
    */
    async buscarVideos(busqueda) {

        busqueda = String(busqueda || '').trim();

        if (!busqueda || busqueda.length > 200) {
            Alerts.warning(
                'Ingresa una búsqueda válida de hasta 200 caracteres.',
                'Buscar videos'
            );
            return;
        }

        if (this.solicitudContenido) {
            this.solicitudContenido.abort();
        }

        if (this.solicitudRuta) {
            this.solicitudRuta.abort();
            this.solicitudRuta = null;
        }

        const solicitud = $.ajax({
            url: this.modulo.$modulo.attr('BuscarContenidoBiblioteca'),
            type: 'GET',
            dataType: 'json',
            cache: false,
            data: {
                busqueda: busqueda
            }
        });

        this.solicitudContenido = solicitud;

        try {

            const response = await solicitud;

            if (this.solicitudContenido !== solicitud) {
                return;
            }

            if (response.Status !== 'OK') {
                throw new Error(response.Message);
            }

            if (!Array.isArray(response.Data)) {
                throw new Error('Los resultados de búsqueda no son válidos.');
            }

            // Mostrar exclusivamente archivos de video.
            this.contenido = response.Data.filter(item =>
                String(item.tipo_archivo || '').toUpperCase() === 'VIDEO'
            );

            this.renderizarContenido();

            // Mostrar que estamos visualizando una búsqueda.
            this.renderizarRuta([]);

            $('#playlistSelectorBreadcrumb').append(
                $('<i>', {
                    class: 'fa-solid fa-chevron-right small text-muted'
                }),
                $('<span>', {
                    class: 'fw-bold text-dark',
                    text: 'Resultados de búsqueda'
                })
            );

            if (response.LimiteAlcanzado) {

                $('#playlistSelectorContenido').prepend(
                    $('<div>', {
                        class: 'alert alert-warning py-2 small',
                        text: 'Se alcanzó el límite de resultados. Intenta una búsqueda más específica.'
                    })
                );

            }

        } catch (error) {

            if (error.statusText === 'abort' ||
                this.solicitudContenido !== solicitud) {
                return;
            }

            const mensaje = Alerts.obtenerMensajeError(error).replace(/^(?:Error:\s*)+/i, '').trim();
            Alerts.error(mensaje, 'Buscar videos');

        } finally {

            if (this.solicitudContenido === solicitud) {
                this.solicitudContenido = null;
            }

        }

    }

    // ======================================================
    // RENDERIZADO DE VISTAS
    // ======================================================

    /**
     * Renderiza las carpetas y videos disponibles.
     */
    renderizarContenido() {

        const $contenedor = $('#playlistSelectorContenido');
        $contenedor.empty();

        if (this.contenido.length === 0) {

            $contenedor.append(
                $('<div>', {
                    class: 'text-center text-muted py-4',
                    text: 'No hay videos o carpetas disponibles.'
                })
            );

            return;

        }

        const fragmento = document.createDocumentFragment();

        this.contenido.forEach(item => {

            const $elemento = item.tipo_elemento === 'CARPETA' ? this.crearCarpeta(item) : this.crearVideo(item);
            fragmento.appendChild($elemento[0]);

        });

        $contenedor.append(fragmento);

    }

    /**
    * Construye una carpeta de la Biblioteca Multimedia.
    * @param {Object} carpeta Información de la carpeta.
    * @returns {JQuery} Elemento de navegación.
    */
    crearCarpeta(carpeta) {

        const $elemento = $(`
            <button type="button"
                    class="playlist-selector-item playlist-selector-folder">

                <span class="playlist-selector-folder-icon">
                    <i class="fa-solid fa-folder"></i>
                </span>

                <span class="playlist-selector-item-info">
                    <span class="playlist-selector-item-name"></span>
                </span>

                <i class="fa-solid fa-chevron-right playlist-selector-chevron"></i>

            </button>
        `);

        $elemento.attr('data-id-carpeta', carpeta.id_elemento);
        $elemento.find('.playlist-selector-item-name').text(carpeta.nombre).attr('title', carpeta.nombre);

        return $elemento;

    }

    /**
    * Construye un video disponible en la biblioteca.
    * @param {Object} video Información multimedia.
    * @returns {JQuery} Elemento multimedia.
    */
    crearVideo(video) {

        const $elemento = $(`
            <div class="playlist-selector-item playlist-selector-video">

                <input type="checkbox"
                       class="form-check-input playlist-selector-checkbox">

                <div class="playlist-selector-thumbnail">
                    <i class="fa-solid fa-film"></i>
                </div>

                <div class="playlist-selector-item-info">
                    <div class="playlist-selector-item-name"></div>
                    <div class="playlist-selector-item-meta"></div>
                </div>

                <button type="button"
                        class="playlist-selector-action"
                        data-action="reproducir"
                        title="Reproducir video"
                        aria-label="Reproducir video">

                    <i class="fa-regular fa-circle-play"></i>

                </button>

            </div>
        `);

        const idArchivo = String(video.id_elemento);
        const seleccionado = this.seleccionados.has(idArchivo);
        const duracion = this.modulo.formatearDuracion(video.duracion_segundos);
        const extension = String(video.extension || '').replace(/^\./, '').toUpperCase();

        $elemento.attr('data-id-archivo', idArchivo);
        $elemento.toggleClass('selected', seleccionado);
        $elemento.find('.playlist-selector-checkbox').prop('checked', seleccionado).attr('aria-label', `Seleccionar ${video.nombre}`);
        $elemento.find('.playlist-selector-item-name').text(video.nombre).attr('title', video.nombre);
        $elemento.find('.playlist-selector-item-meta').text(`${duracion} · ${extension}`);

        // Miniatura multimedia.
        const urlMiniatura = this.modulo.$modulo.attr('ObtenerMiniaturaMultimedia');
        const $miniatura = $elemento.find('.playlist-selector-thumbnail');
        const $icono = $miniatura.find('i');

        const $imagen = $('<img>', {
            alt: '',
            loading: 'lazy',
            decoding: 'async',
            class: 'w-100 h-100 object-fit-cover'
        });

        $imagen.one('load', function () {
            $icono.addClass('d-none');
        });

        $imagen.one('error', function () {
            $(this).remove();
        });

        $miniatura.append($imagen);

        $imagen.attr('src', `${urlMiniatura}?id_archivo=${encodeURIComponent(idArchivo)}`);

        return $elemento;

    }

    /**
    * Construye los niveles de navegación de la biblioteca.
    * @param {Array} niveles Jerarquía recuperada desde SQL.
    */
    renderizarRuta(niveles) {

        const $ruta = $('#playlistSelectorBreadcrumb');

        // Conservar el botón original de Biblioteca.
        $ruta.children().not('#btnSelectorRaiz').remove();
        const carpetas = niveles.filter(item => Number(item.nivel) > 0).sort((a, b) => Number(a.nivel) - Number(b.nivel));

        carpetas.forEach(carpeta => {

            const idCarpeta = Number(carpeta.id_carpeta);
            const esActual = idCarpeta === this.idCarpetaActual;
            $ruta.append(`
                <i class="fa-solid fa-chevron-right small text-muted"
                   aria-hidden="true"></i>
            `);

            const $boton = $('<button>', {
                type: 'button',
                class: 'playlist-breadcrumb-link',
                text: carpeta.nombre_carpeta,
                title: carpeta.nombre_carpeta,
                'data-id-carpeta': idCarpeta
            });

            if (esActual) {
                $boton.addClass('fw-bold text-dark').attr('aria-current', 'page').prop('disabled', true);
            }

            $ruta.append($boton);

        });

    }

    /**
     * Renderiza los videos seleccionados en el panel derecho.
     */
    renderizarSeleccionados() {

        const $contenedor = $('#playlistSelectorSeleccionados');

        $contenedor.empty();
        const fragmento = document.createDocumentFragment();

        this.seleccionados.forEach(video => {

            const $elemento = this.crearVideo(video);

            $elemento.removeClass('playlist-selector-video selected');
            $elemento.find('.playlist-selector-checkbox').remove();

            $elemento.append(`
                <button type="button"
                        class="playlist-selector-action playlist-selector-remove"
                        data-action="retirar"
                        title="Retirar de la selección"
                        aria-label="Retirar de la selección">

                    <i class="fa-solid fa-xmark"></i>

                </button>
            `);

            fragmento.appendChild($elemento[0]);

        });

        $contenedor.append(fragmento);
        this.actualizarResumenSeleccion();

    }

    /**
    * Sincroniza los videos visibles con la selección actual.
    */
    sincronizarSeleccion() {

        $('#playlistSelectorContenido .playlist-selector-video').each((index, elemento) => {

                const $elemento = $(elemento);
                const idArchivo = $elemento.attr('data-id-archivo');
                const seleccionado = this.seleccionados.has(idArchivo);

                $elemento.toggleClass('selected', seleccionado);
                $elemento.find('.playlist-selector-checkbox')
                    .prop('checked', seleccionado);

        });

    }

    /**
    * Actualiza los contadores, duración y controles de selección.
    */
    actualizarResumenSeleccion() {

        const cantidad = this.seleccionados.size;
        let duracionTotal = 0;

        this.seleccionados.forEach(video => {

            duracionTotal += Number(video.duracion_segundos) || 0;

        });

        $('#playlistSelectorCantidad').text(cantidad);
        $('#playlistSelectorTotal').text(cantidad === 1 ? '1 video' : `${cantidad} videos`);
        $('#playlistSelectorDuracion').text(this.modulo.formatearDuracion(duracionTotal));
        $('#playlistSelectorEmpty').toggleClass('d-none', cantidad > 0);
        $('#btnLimpiarSeleccion, #btnConfirmarVideosPlaylist').prop('disabled', cantidad === 0);
        $('#playlistSelectorTextoAgregar').text(cantidad === 0 ? 'Agregar videos' : cantidad === 1 ? 'Agregar 1 video' : `Agregar ${cantidad} videos`);

    }

    /**
    * Transfiere los videos seleccionados al editor.
    */
    confirmarSeleccion() {

        if (this.seleccionados.size === 0) {

            Alerts.warning('Debes seleccionar al menos un video.', 'Agregar videos');
            return;

        }

        $('#btnConfirmarVideosPlaylist').prop('disabled', true);
        const videos = Array.from(this.seleccionados.values());
        this.modulo.editor.agregarVideos(videos);
        this.modalSelector.hide();

    }




}
