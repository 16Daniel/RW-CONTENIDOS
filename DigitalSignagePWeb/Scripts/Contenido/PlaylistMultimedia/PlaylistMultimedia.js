class PlaylistMultimedia {

    constructor() {

        this.$modulo = $('#playlist-multimedia');

        // Información de playlists y catálogos.
        this.playlists = [];
        this.estatus = [];
        this.modosReproduccion = [];

        // Control del buscador.
        this.searchTimeout = null;

        // Se instancia el editor y el selector de contenido multimedia.
        this.editor = new PlaylistEditor(this);
        this.selector = new PlaylistSelector(this);

        this.modalVistaPrevia = null;
        this.regresarAlSelector = false;
    }

    /**
     * Inicializa el módulo de administración de playlists.
     */
    async init() {

        try {

            if (!this.$modulo.length) {
                return;
            }

            this.registrarEventos();
            this.mostrarListado();

        
            await this.cargarEstatus();
            await this.cargarModosReproduccion();
            await this.cargarPlaylists();

            // Inicializar el editor y el selector de contenido multimedia.
            await this.editor.init();
            await this.selector.init();

            this.inicializarVistaPrevia();

        } catch (error) {

            Alerts.error(error.message, 'Playlists Multimedia');

        }

    }

    // ======================================================
    // CATÁLOGOS
    // ======================================================

    /**
     * Obtiene el catálogo de modos de reproducción.
     * Los registros se conservan en memoria para reutilizarlos
     * durante la creación y edición de playlists.
     */
    async cargarModosReproduccion() {

        try {
            Loading();
            const response = await $.ajax({
                url: this.$modulo.attr('ListarModosReproduccion'),
                type: 'GET',
                dataType: 'json',
                cache: false
            });

            if (response.Status !== 'OK') {
                throw new Error(response.Message);
            }

            this.modosReproduccion = response.Data || [];
            this.renderizarModosReproduccion();

        } catch (error) {

            const mensaje = (error?.responseJSON?.Message || error?.message || 'No fue posible obtener los modos de reproducción.').replace(/^(?:Error:\s*)+/i, '').trim();
            Alerts.error(mensaje, 'Modos de reproducción');

        } finally {

            StopLoading();

        }

    }

    /**
    * Obtiene el catálogo de estatus permitidos para las playlists.
    * Conserva los registros en memoria para su reutilización.
    */
    async cargarEstatus() {

        try {

            Loading();

            const response = await $.ajax({
                url: this.$modulo.attr('ListarEstatusPlaylist'),
                type: 'GET',
                dataType: 'json',
                cache: false
            });

            if (response.Status !== 'OK') {
                throw new Error(response.Message);
            }

            this.estatus = response.Data || [];
            this.renderizarEstatus();

        } catch (error) {

            const mensaje = (error?.responseJSON?.Message || error?.message || 'No fue posible obtener el catálogo de estatus.').replace(/^(?:Error:\s*)+/i, '').trim();

            Alerts.error(mensaje, 'Estatus de playlists');

        } finally {

            StopLoading();

        }

    }

    // ======================================================
    // CONSULTA DE PLAYLISTS
    // ======================================================

    /**
    * Obtiene las playlists registradas en SQL Server.
    * Conserva los registros en memoria para aplicar filtros
    * y calcular los indicadores sin consultas adicionales.
    */
    async cargarPlaylists() {

        const $boton = $('#btnActualizarPlaylists');

        if ($boton.prop('disabled')) {
            return;
        }

        $boton.prop('disabled', true);

        try {
            Loading();
            const response = await $.ajax({
                url: this.$modulo.attr('ListarPlaylists'),
                type: 'GET',
                dataType: 'json',
                cache: false
            });

            if (response.Status !== 'OK') {
                throw new Error(response.Message);
            }

            this.playlists = response.Data || [];

            this.actualizarKpis();
            this.aplicarFiltros();

        } catch (error) {

            const mensaje = (error?.responseJSON?.Message || error?.message || 'No fue posible obtener las playlists.').replace(/^(?:Error:\s*)+/i, '').trim();

            Alerts.error(mensaje, 'Playlists Multimedia');

        } finally {

            $boton.prop('disabled', false);
            StopLoading();

        }

    }

    // ======================================================
    // OPERACIONES DE PLAYLISTS
    // ======================================================

    /**
    * Cambia el estatus administrativo de una playlist.
    * Solicita confirmación antes de ejecutar la operación
    * y actualiza el listado después de guardar los cambios.
    *
    * @param {number} idPlaylist Identificador de la playlist.
    */
    async cambiarEstatusPlaylist(idPlaylist) {

        // Evitar operaciones simultáneas.
        if (this.cambioEstatusEnProceso) {
            return;
        }

        this.cambioEstatusEnProceso = true;
        let mostrandoLoading = false;

        try {

            // Recuperar la playlist desde memoria.
            const playlist = this.playlists.find(item =>
                Number(item.id_playlist) === Number(idPlaylist)
            );

            if (!playlist) {
                throw new Error('No se encontró la playlist seleccionada.');
            }

            // Determinar el estatus que corresponde aplicar.
            const esActivo = this.normalizarTexto(playlist.estatus) === 'activo';

            const nuevoEstatus = this.estatus.find(item => this.normalizarTexto(item.estatus) === (esActivo ? 'inactivo' : 'activo'));

            if (!nuevoEstatus) {
                throw new Error('No se encontró el estatus requerido en el catálogo.');
            }

            const accion = esActivo ? 'Desactivar' : 'Activar';

            // Solicitar confirmación.
            const confirmado = await Alerts.confirm(
                `¿Deseas ${accion.toLowerCase()} la playlist "${playlist.nombre}"?`,
                `${accion} playlist`,
                accion
            );

            if (!confirmado) {
                return;
            }

            Loading();
            mostrandoLoading = true;

            // Ejecutar el cambio de estatus.
            const response = await $.ajax({
                url: this.$modulo.attr('CambiarEstatusPlaylist'),
                type: 'POST',
                dataType: 'json',
                data: {
                    id_playlist: playlist.id_playlist,
                    id_estatus: nuevoEstatus.id_estatus
                }
            });

            if (response.Status !== 'OK') {
                throw new Error(response.Message);
            }

            // Finalizar el indicador antes de actualizar el listado.
            StopLoading();
            mostrandoLoading = false;

            // Recuperar la información actualizada desde SQL Server.
            await this.cargarPlaylists();

            Alerts.success(response.Message);

        } catch (error) {

            const mensaje = Alerts.obtenerMensajeError(error)
                .replace(/^(?:Error:\s*)+/i, '')
                .trim();

            Alerts.error(mensaje, 'Cambio de estatus');

        } finally {

            this.cambioEstatusEnProceso = false;

            // Información temporal del cambio de estatus.
            this.playlistCambioEstatus = null;
            this.modalEstatusPlaylist = null;

            if (mostrandoLoading) {
                StopLoading();
            }

        }

    }

    // ======================================================
    // RENDERIZADO DE VISTAS
    // ======================================================
    /**
    * Genera las opciones de reproducción a partir del catálogo.
    */
    renderizarModosReproduccion() {

        const $contenedor = $('#playlistModosReproduccion');
        $contenedor.empty();
        const fragment = document.createDocumentFragment();

        this.modosReproduccion.forEach(modo => {

            const presentacion = this.obtenerPresentacionModo(modo.codigo);
            const $opcion = $(`
                <label class="playlist-mode-option">
                    <input type="radio" name="modoReproduccion" class="playlist-mode-radio" required>
                    <i class="fa-solid playlist-mode-icon"></i>
                    <span class="playlist-mode-info">
                        <span class="playlist-mode-name"></span>
                        <span class="playlist-mode-description"></span>
                    </span>
                    <i class="fa-solid fa-circle-check playlist-mode-check"></i>
                </label>
            `);

            $opcion.find('input').val(modo.id_modo_reproduccion);
            $opcion.find('.playlist-mode-icon').addClass(presentacion.icono);
            $opcion.find('.playlist-mode-name').text(modo.descripcion);
            $opcion.find('.playlist-mode-description').text(presentacion.descripcion);

            fragment.appendChild($opcion[0]);

        });
        $contenedor.append(fragment);
    }

    /**
    * Obtiene la presentación visual de un modo de reproducción.
    * Los modos nuevos utilizan una presentación genérica.
    *
    * @param {string} codigo Código del catálogo.
    * @returns {Object} Icono y descripción visual.
    */
    obtenerPresentacionModo(codigo) {

        switch (String(codigo || '').toUpperCase()) {

            case 'SECUENCIAL':
                return {
                    icono: 'fa-list-ol',
                    descripcion: 'En el orden definido'
                };

            case 'ALEATORIO':
                return {
                    icono: 'fa-shuffle',
                    descripcion: 'En orden aleatorio'
                };

            default:
                return {
                    icono: 'fa-circle-play',
                    descripcion: 'Modo de reproducción'
                };

        }

    }

    /**
    * Genera las opciones del filtro de estatus
    * a partir del catálogo obtenido del Backend.
    */
    renderizarEstatus() {

        const $select = $('#ddlEstatusPlaylist');
        $select.empty();
        $select.append(new Option('Todos los estatus', ''));

        const fragment = document.createDocumentFragment();

        this.estatus.forEach(item => {
            fragment.appendChild(new Option(item.estatus, item.id_estatus));
        });
        $select.append(fragment);

    }

    /**
    * Actualiza los indicadores generales de playlists
    * utilizando los registros disponibles en memoria.
    */
    actualizarKpis() {

        let activas = 0;
        let inactivas = 0;
        let videosAsignados = 0;

        this.playlists.forEach(playlist => {

            const estatus = String(playlist.estatus || '').trim().toUpperCase();

            if (estatus === 'ACTIVO') {
                activas++;
            } else if (estatus === 'INACTIVO') {
                inactivas++;
            }

            videosAsignados += Number(playlist.cantidad_videos) || 0;

        });

        $('#kpiTotalPlaylists').text(this.playlists.length);
        $('#kpiPlaylistsActivas').text(activas);
        $('#kpiPlaylistsInactivas').text(inactivas);
        $('#kpiVideosAsignados').text(videosAsignados);

    }

    /**
    * Genera las tarjetas de las playlists recibidas.
    *
    * @param {Array} playlists Playlists que se mostrarán.
    */
    renderizarPlaylists(playlists) {

        const $contenedor = $('#playlistCards');
        $contenedor.empty();

        $('#playlistTotal').text(
            `${playlists.length} ${playlists.length === 1 ? 'playlist' : 'playlists'}`
        );

        // Mostrar estado vacío cuando no existan registros.
        if (!playlists.length) {

            $contenedor.append(`
            <div class="text-center text-muted py-4">
                <i class="fa-solid fa-list-ul fa-2x mb-3"></i>
                <p class="mb-0">No se encontraron playlists.</p>
            </div>
        `);
            return;
        }

        const fragment = document.createDocumentFragment();

        // Generar las tarjetas.
        playlists.forEach(playlist => {

            const modo = this.modosReproduccion.find(item =>
                Number(item.id_modo_reproduccion) ===
                Number(playlist.id_modo_reproduccion)
            );

            const presentacion = this.obtenerPresentacionModo(modo?.codigo);

            const esActivo = String(playlist.estatus || '').trim().toUpperCase() === 'ACTIVO';

            const $tarjeta = $(`
                <article class="playlist-card">

                    <div class="playlist-card-layout">

                        <div class="playlist-card-main">
                            <div class="d-flex align-items-center gap-3">

                                <div class="playlist-card-icon">
                                    <i class="fa-solid fa-list-ul"></i>
                                </div>

                                <div class="playlist-card-info">
                                    <div class="playlist-card-name"></div>
                                    <div class="playlist-card-description"></div>
                                    <div class="playlist-card-mode">
                                        <i class="fa-solid me-1"></i>
                                        <span></span>
                                    </div>
                                </div>

                            </div>
                        </div>

                        <div class="playlist-card-videos">
                            <div class="playlist-card-label">Videos</div>
                            <div class="playlist-card-value">
                                <i class="fa-solid fa-film playlist-responsive-icon"></i>
                                <span></span>
                            </div>
                        </div>

                        <div class="playlist-card-duration">
                            <div class="playlist-card-label">Duración total</div>
                            <div class="playlist-card-value">
                                <i class="fa-regular fa-clock playlist-responsive-icon"></i>
                                <span></span>
                            </div>
                        </div>

                        <div class="playlist-card-status">
                            <span class="playlist-status"></span>
                        </div>

                        <div class="playlist-card-actions">
                            <div class="d-flex justify-content-end align-items-center gap-2">

                                <button type="button"
                                        class="playlist-btn-icon playlist-btn-edit"
                                        data-action="editar"
                                        title="Editar playlist"
                                        aria-label="Editar playlist">

                                    <i class="fa-solid fa-pen"></i>
                                    <span class="playlist-edit-text">Editar</span>

                                </button>

                                <button type="button"
                                        class="playlist-btn-icon"
                                        data-action="cambiar-estatus">

                                    <i class="fa-solid fa-power-off"></i>

                                </button>

                            </div>
                        </div>

                    </div>

                </article>
            `);

            // Identificador de la playlist.
            $tarjeta.attr('data-id-playlist', playlist.id_playlist);

            // Color de identificación de la playlist.
            $tarjeta.css('--playlist-color', this.normalizarColorPlaylist(playlist.color_hex));

            // Información general.
            $tarjeta.find('.playlist-card-name').text(playlist.nombre);
            $tarjeta.find('.playlist-card-description').text(playlist.descripcion || 'Sin descripción');

            // Modo de reproducción.
            $tarjeta.find('.playlist-card-mode i').addClass(presentacion.icono);
            $tarjeta.find('.playlist-card-mode span').text(playlist.modo_reproduccion);

            // Cantidad de videos.
            $tarjeta.find('.playlist-card-videos .playlist-card-value span').text(playlist.cantidad_videos);
            // Duración total.
            $tarjeta.find('.playlist-card-duration .playlist-card-value span').text(this.formatearDuracion(playlist.duracion_total_segundos));
            // Estatus.
            $tarjeta.find('.playlist-status').addClass(esActivo ? 'playlist-status-active' : 'playlist-status-inactive').text(playlist.estatus);

            // Acción de cambio de estatus.
            const accion = esActivo ? 'Desactivar playlist' : 'Activar playlist';

            $tarjeta.find('[data-action="cambiar-estatus"]').attr({ title: accion, 'aria-label': accion});

            fragment.appendChild($tarjeta[0]);

        });

        $contenedor.append(fragment);

    }

    // ======================================================
    // FILTROS
    // ======================================================

    /**
    * Aplica los filtros de búsqueda y estatus sobre las
    * playlists almacenadas en memoria.
    */
    aplicarFiltros() {

        const busqueda = this.normalizarTexto(
            $('#txtBuscarPlaylist').val()
        );

        const idEstatus = $('#ddlEstatusPlaylist').val();

        const playlistsFiltradas = this.playlists.filter(playlist => {

            const coincideNombre = !busqueda || this.normalizarTexto(playlist.nombre).includes(busqueda);
            const coincideEstatus = !idEstatus || String(playlist.id_estatus) === String(idEstatus);

            return coincideNombre && coincideEstatus;

        });

        this.renderizarPlaylists(playlistsFiltradas);

    }

    // ======================================================
    // UTILIDADES
    // ======================================================

    /**
    * Convierte una duración en segundos al formato HH:mm:ss.
    *
    * @param {number} segundos Duración total en segundos.
    * @returns {string} Duración formateada.
    */
    formatearDuracion(segundos) {

        const total = Math.max(
            0,
            Math.floor(Number(segundos) || 0)
        );

        const horas = Math.floor(total / 3600);
        const minutos = Math.floor((total % 3600) / 60);
        const restantes = total % 60;

        return [
            horas,
            minutos,
            restantes
        ].map(valor => String(valor).padStart(2, '0')).join(':');

    }

    /**
    * Normaliza un texto para realizar búsquedas sin distinguir
    * mayúsculas, minúsculas ni acentos.
    *
    * @param {string} texto Texto que se desea normalizar.
    * @returns {string} Texto normalizado.
    */
    normalizarTexto(texto) {

        return String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

    }

    /**
    * Configura la representación visual de un estatus.
    *
    * @param {string} selector Contenedor del estatus.
    * @param {string} estatus Nombre del estatus administrativo.
    */
    renderizarEstadoModal(selector, estatus) {

        const $estado = $(selector);

        const esActivo =
            this.normalizarTexto(estatus) === 'activo';

        const clase = esActivo ? 'active' : 'inactive';

        $estado.find('.playlist-status-circle').removeClass('playlist-status-circle--active playlist-status-circle--inactive').addClass(`playlist-status-circle--${clase}`);

        $estado.find('.playlist-status-circle i')
            .attr(
                'class',
                esActivo
                    ? 'fa-regular fa-circle-check'
                    : 'fa-solid fa-power-off'
            );

        $estado.find('.playlist-status-label')
            .removeClass(
                'playlist-status-label--active playlist-status-label--inactive'
            )
            .addClass(`playlist-status-label--${clase}`)
            .text(estatus);

    }

    /**
    * Ejecuta el cambio de estatus confirmado por el usuario.
    * Actualiza el listado y los indicadores después de guardar.
    */
    async cambiarEstatusPlaylist() {

        if (this.cambioEstatusEnProceso || !this.playlistCambioEstatus) {
            return;
        }

        this.cambioEstatusEnProceso = true;

        const datos = { ...this.playlistCambioEstatus };
        const $boton = $('#btnConfirmarEstatusPlaylist');

        let mostrandoLoading = false;

        $boton.prop('disabled', true);

        try {

            // Cerrar el modal antes de ejecutar la operación.
            this.modalEstatusPlaylist.hide();

            Loading();
            mostrandoLoading = true;

            const response = await $.ajax({
                url: this.$modulo.attr('CambiarEstatusPlaylist'),
                type: 'POST',
                dataType: 'json',
                data: datos
            });

            if (response.Status !== 'OK') {
                throw new Error(response.Message);
            }

            StopLoading();
            mostrandoLoading = false;

            // Actualizar listado e indicadores.
            await this.cargarPlaylists();

            Alerts.success(response.Message);

        } catch (error) {

            const mensaje = Alerts.obtenerMensajeError(error)
                .replace(/^(?:Error:\s*)+/i, '')
                .trim();

            Alerts.error(mensaje, 'Cambio de estatus');

        } finally {

            if (mostrandoLoading) {
                StopLoading();
            }

            this.playlistCambioEstatus = null;
            this.cambioEstatusEnProceso = false;

            $boton.prop('disabled', false);

        }

    }

    /**
    * Valida y normaliza un color hexadecimal de playlist.
    * @param {string} color Color recibido.
    * @returns {string} Color válido o color predeterminado.
    */
    normalizarColorPlaylist(color) {

        if (typeof color !== 'string' || color.length !== 7 || !/^#[0-9a-fA-F]{6}$/.test(color)) {
            return '#94A3B8';
        }
        return color.toUpperCase();

    }
        
    // ======================================================
    // EVENTOS
    // ======================================================

    /**
    * Registra los eventos del módulo.
    */
    registrarEventos() {

        // Buscador de playlists con debounce.
        $('#txtBuscarPlaylist').on('input', () => {

            clearTimeout(this.searchTimeout);

            this.searchTimeout = setTimeout(() => {
                this.searchTimeout = null;
                this.aplicarFiltros();
            }, 300);

        });

        // Filtro por estatus.
        $('#ddlEstatusPlaylist').on('change', () => {

            clearTimeout(this.searchTimeout);
            this.searchTimeout = null;

            this.aplicarFiltros();

        });

        // Actualización manual del listado.
        $('#btnActualizarPlaylists').on('click', async () => {

            await this.cargarPlaylists();

        });

        // Cambio de estatus de una playlist.
        // Abrir modal de cambio de estatus.
        $('#playlistCards').on('click', '[data-action="cambiar-estatus"]', (e) => {

            const idPlaylist = Number(
                $(e.currentTarget)
                    .closest('.playlist-card')
                    .attr('data-id-playlist')
            );

            this.abrirModalEstatusPlaylist(idPlaylist);

        });

        // Confirmar el cambio de estatus.
        $('#btnConfirmarEstatusPlaylist').on('click', async () => {

            await this.cambiarEstatusPlaylist();

        });

        // Liberar el foco antes de ocultar el modal.
        $('#modalEstatusPlaylist').on('hide.bs.modal', function () {

            const elementoActivo = document.activeElement;

            if (elementoActivo && this.contains(elementoActivo)) {
                elementoActivo.blur();
            }

        });

        // Limpiar la información temporal al cerrar el modal.
        $('#modalEstatusPlaylist').on('hidden.bs.modal', () => {

            this.playlistCambioEstatus = null;

        });

    }

    // ======================================================
    // NAVEGACIÓN ENTRE VISTAS
    // ======================================================

    /**
     * Muestra el listado principal y oculta el editor.
     */
    mostrarListado() {

        $('#playlistVistaEditor').addClass('d-none');
        $('#playlistVistaListado').removeClass('d-none');

    }

    /**
    * Oculta el listado y muestra el editor de playlists.
    */
    mostrarEditor() {

        $('#playlistVistaListado').addClass('d-none');

        $('#playlistVistaEditor').removeClass('d-none');

    }

    // ======================================================
    // MODALES
    // ======================================================
    /**
    * Prepara y muestra el modal de cambio de estatus.
    *
    * @param {number} idPlaylist Identificador de la playlist.
    */
    abrirModalEstatusPlaylist(idPlaylist) {

        if (this.cambioEstatusEnProceso) {
            return;
        }

        try {

            const playlist = this.playlists.find(item =>
                Number(item.id_playlist) === Number(idPlaylist)
            );

            if (!playlist) {
                throw new Error('No se encontró la playlist seleccionada.');
            }

            const esActivo = this.normalizarTexto(playlist.estatus) === 'activo';

            const nuevoEstatus = this.estatus.find(item => this.normalizarTexto(item.estatus) === (esActivo ? 'inactivo' : 'activo'));

            if (!nuevoEstatus) {
                throw new Error('No se encontró el estatus requerido en el catálogo.');
            }

            // Validar la versión antes de permitir la operación.
            if (!/^0x[0-9a-fA-F]{16}$/.test(playlist.version_registro || '')) {

                Alerts.warning(
                    'Actualiza el listado antes de modificar la playlist.',
                    'Cambio de estatus'
                );

                return;
            }

            // Conservar únicamente los identificadores necesarios.
            this.playlistCambioEstatus = {
                id_playlist: playlist.id_playlist,
                id_estatus: nuevoEstatus.id_estatus,
                version_registro: playlist.version_registro
            };

            const accion = esActivo ? 'Desactivar' : 'Activar';

            // Título y descripción.
            $('#playlistEstatusTitulo').text(`${accion} playlist`);

            $('#playlistEstatusDescripcion')
                .empty()
                .append(
                    document.createTextNode(
                        `¿Confirmas ${esActivo ? 'la desactivación' : 'la activación'} de `
                    ),
                    $('<strong>').text(playlist.nombre),
                    document.createTextNode('?')
                );

            // Representación visual de los estatus.
            this.renderizarEstadoModal(
                '#playlistEstatusActual',
                playlist.estatus
            );

            this.renderizarEstadoModal(
                '#playlistEstatusNuevo',
                nuevoEstatus.estatus
            );

            // Mensaje informativo.
            $('#playlistEstatusMensaje').text( esActivo
                    ? 'La playlist pasará a estado inactivo. Su contenido y configuración se conservarán.'
                    : 'La playlist pasará a estado activo y estará disponible para su programación.'
            );

            // Configurar el botón de confirmación.
            $('#btnConfirmarEstatusPlaylist')
                .removeClass(
                    'playlist-status-confirm--active playlist-status-confirm--inactive'
                )
                .addClass(
                    esActivo
                        ? 'playlist-status-confirm--inactive'
                        : 'playlist-status-confirm--active'
                )
                .text(accion)
                .prop('disabled', false);

            // Obtener o reutilizar la instancia del modal.
            this.modalEstatusPlaylist = bootstrap.Modal.getOrCreateInstance(
                document.getElementById('modalEstatusPlaylist')
            );

            this.modalEstatusPlaylist.show();

        } catch (error) {

            this.playlistCambioEstatus = null;

            Alerts.error(
                Alerts.obtenerMensajeError(error),
                'Cambio de estatus'
            );

        }

    }

    // ======================================================
    // VISTA PREVIA MULTIMEDIA
    // ======================================================

    /**
    * Inicializa el modal y los eventos del reproductor.
    */
    inicializarVistaPrevia() {

        this.modalVistaPrevia = bootstrap.Modal.getOrCreateInstance(
            document.getElementById('modalPlaylistVistaPrevia')
        );

        $('#modalPlaylistVistaPrevia').on('hide.bs.modal', () => {

            this.liberarVistaPrevia();
            $(document.activeElement).blur();

        });

        $('#modalPlaylistVistaPrevia').on('hidden.bs.modal', () => {

            if (this.regresarAlSelector) {

                this.regresarAlSelector = false;
                this.selector.modalSelector.show();

            }

        });

    }

    /**
    * Abre la vista previa de un video.
    * @param {Object} video Información multimedia.
    * @param {boolean} desdeSelector Indica si se abrió desde el selector.
    */
    reproducirVideo(video, desdeSelector = false) {

        if (!video) {
            return;
        }

        const idArchivo = String(
            video.id_archivo ?? video.id_elemento ?? ''
        );

        if (!/^[1-9]\d*$/.test(idArchivo)) {

            Alerts.error('El identificador del archivo no es válido.', 'Vista previa multimedia');
            return;

        }

        const urlVistaPrevia = this.$modulo.attr('ObtenerVistaPreviaMultimedia');

        if (!urlVistaPrevia) {

            Alerts.error('No se encontró la URL de reproducción.', 'Vista previa multimedia');
            return;

        }

        this.liberarVistaPrevia();
        const nombre = video.nombre_archivo || video.nombre;
        const extension = String(video.extension || '').replace(/^\./, '').toUpperCase();

        $('#playlistPreviewNombre').text(nombre);
        $('#playlistPreviewFormato').text(extension);
        $('#playlistPreviewDuracion').text(this.formatearDuracion(video.duracion_segundos));
        $('#playlistPreviewTipo').text('Video');

        this.regresarAlSelector = desdeSelector;

        const mostrarVistaPrevia = () => {

            const reproductor = document.getElementById('playlistPreviewVideo');
            reproductor.src = `${urlVistaPrevia}?id_archivo=${encodeURIComponent(idArchivo)}`;
            this.modalVistaPrevia.show();

        };

        if (desdeSelector) {

            $('#modalSelectorMultimedia').one('hidden.bs.modal', mostrarVistaPrevia);
            this.selector.modalSelector.hide();

        } else {

            mostrarVistaPrevia();

        }

    }

    /**
    * Detiene la reproducción y libera el recurso multimedia.
    */
    liberarVistaPrevia() {

        const reproductor = document.getElementById(
            'playlistPreviewVideo'
        );
        reproductor.pause();
        reproductor.removeAttribute('src');
        reproductor.load();

    }

}

const PlaylistMultimediaCs = new PlaylistMultimedia();

$(document).ready(async function () {

    await PlaylistMultimediaCs.init();

});