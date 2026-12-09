class PlaylistEditor {

    constructor(modulo) {

        this.modulo = modulo;

        this.idPlaylist = null;
        this.videos = [];

        this.cargandoPlaylist = false;
        this.idEstatusPlaylist = null;

        this.versionRegistro = null;

    }

    /**
     * Inicializa los eventos del editor de playlists.
     */
    async init() {

        this.registrarEventos();

    }

    // ======================================================
    // RENDERIZADO DE VISTAS
    // ======================================================

    /**
    * Renderiza los videos de la playlist en el orden actual.
    */
    renderizarVideos() {
        const $contenedor = $('#playlistEditorVideos');

        $contenedor.empty();

        const fragmento = document.createDocumentFragment();
        const urlMiniatura = this.modulo.$modulo.attr(
            'ObtenerMiniaturaMultimedia'
        );

        this.videos.forEach((video, index) => {

            const $tarjeta = $(`
                <div class="playlist-video-card">
                    <div class="d-flex align-items-center gap-3">

                        <div class="playlist-video-handle"
                             title="Arrastrar para cambiar posición">
                            <i class="fa-solid fa-grip-vertical"></i>
                        </div>

                        <div class="playlist-video-thumbnail">
                            <i class="fa-solid fa-film"></i>
                        </div>

                        <div class="playlist-video-info">
                            <div class="playlist-video-name"></div>
                            <div class="playlist-video-meta"></div>
                        </div>

                    </div>

                    <div class="playlist-video-footer">

                        <span class="playlist-video-position"></span>

                        <div class="d-flex align-items-center gap-2">

                            <button type="button"
                                    class="playlist-btn-icon"
                                    data-action="subir"
                                    title="Subir posición"
                                    aria-label="Subir posición">
                                <i class="fa-solid fa-chevron-up"></i>
                            </button>

                            <button type="button"
                                    class="playlist-btn-icon"
                                    data-action="bajar"
                                    title="Bajar posición"
                                    aria-label="Bajar posición">
                                <i class="fa-solid fa-chevron-down"></i>
                            </button>

                            <button type="button"
                                    class="playlist-btn-icon"
                                    data-action="reproducir"
                                    title="Reproducir video"
                                    aria-label="Reproducir video">
                                <i class="fa-regular fa-circle-play"></i>
                            </button>

                            <button type="button"
                                    class="playlist-btn-icon playlist-video-remove"
                                    data-action="retirar"
                                    title="Retirar de la playlist"
                                    aria-label="Retirar de la playlist">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>

                        </div>
                    </div>
                </div>
            `);

            // Identificar cada posición, incluso si un video está repetido.
            $tarjeta.attr('data-index', index);

            // Información multimedia.
            const nombre = video.nombre_archivo || '';
            const extension = String(video.extension || '').replace(/^\./, '').toUpperCase();

            const duracion = this.modulo.formatearDuracion(
                video.duracion_segundos
            );

            $tarjeta.find('.playlist-video-name').text(nombre).attr('title', nombre);
            $tarjeta.find('.playlist-video-meta').text(`${duracion} · ${extension}`);
            $tarjeta.find('.playlist-video-position').text(`Posición ${index + 1}`);

            // Deshabilitar movimientos fuera de los límites.
            $tarjeta.find('[data-action="subir"]').prop('disabled', index === 0);
            $tarjeta.find('[data-action="bajar"]').prop('disabled', index === this.videos.length - 1);

            // Cargar la miniatura únicamente cuando sea necesaria.
            const $miniatura = $tarjeta.find('.playlist-video-thumbnail');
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

            $imagen.attr(
                'src',
                `${urlMiniatura}?id_archivo=${encodeURIComponent(video.id_archivo)}`
            );

            fragmento.appendChild($tarjeta[0]);
        });

        // Insertar las tarjetas en una sola operación.
        $contenedor.append(fragmento);

        // Mostrar u ocultar el estado vacío.
        $('#playlistEditorEmpty').toggleClass('d-none', this.videos.length > 0);

        this.actualizarResumenVideos();
    }
    /**
    * Actualiza la cantidad de videos y la duración total.
    */
    actualizarResumenVideos() {
        const cantidad = this.videos.length;

        const duracionTotal = this.videos.reduce((total, video) => {
            return total + (Number(video.duracion_segundos) || 0);
        }, 0);

        $('#playlistEditorTotalVideos').text(cantidad);
        $('#playlistEditorDuracionTotal').text(this.modulo.formatearDuracion(duracionTotal));
        $('#playlistEditorContador').text(cantidad === 1 ? '1 video agregado' : `${cantidad} videos agregados`);
    }

    // ======================================================
    // OPERACIONES DEL EDITOR
    // ======================================================

    /**
     * Inicializa el editor para crear una nueva playlist.
     */
    nuevaPlaylist() {

        this.limpiarEditor();

        $('#playlistEditorTitulo').text('Nueva playlist');

        $('#playlistEditorSubtitulo').text(
            'Configura la información y el contenido de la playlist.'
        );

        this.modulo.mostrarEditor();

    }

    /**
    * Consulta la información de una playlist existente
    * y carga sus datos en el editor.
    *
    * @param {number} idPlaylist Identificador de la playlist.
    */
    async editarPlaylist(idPlaylist) {

        if (this.cargandoPlaylist) {
            return;
        }

        // Validar identificador antes de consultar el servidor.
        if (!Number.isSafeInteger(idPlaylist) || idPlaylist <= 0) {

            Alerts.error(
                'El identificador de la playlist no es válido.',
                'Editar playlist'
            );

            return;
        }

        this.cargandoPlaylist = true;
        const $botones = $('#playlistCards [data-action="editar"]');
        $botones.prop('disabled', true);

        try {

            Loading();

            const response = await $.ajax({
                url: this.modulo.$modulo.attr('ObtenerDetallePlaylist'),
                type: 'GET',
                dataType: 'json',
                data: {
                    id_playlist: idPlaylist
                },
                cache: false
            });

            if (response.Status !== 'OK') {
                throw new Error(response.Message);
            }

            if (!Array.isArray(response.Data) || !response.Data.length) {
                throw new Error('No se encontró información de la playlist.');
            }

            const playlist = response.Data[0];

            // Validar la versión recibida desde SQL Server.
            if (!/^0x[0-9a-fA-F]{16}$/.test(playlist.version_registro || '')) {

                throw new Error(
                    'No se recibió una versión válida de la playlist.'
                );

            }

            if (Number(playlist.id_playlist) !== idPlaylist) {
                throw new Error('La información recibida no corresponde a la playlist seleccionada.');
            }

            // Validar que el modo exista en el catálogo cargado.
            const modoValido = this.modulo.modosReproduccion.some(item => Number(item.id_modo_reproduccion) === Number(playlist.id_modo_reproduccion)
            );

            if (!modoValido) {
                throw new Error('El modo de reproducción de la playlist no está disponible.');
            }

            // Restablecer la información del editor.
            this.limpiarEditor();

            // Conservar los identificadores.
            this.idPlaylist = idPlaylist;
            this.idEstatusPlaylist = Number(playlist.id_estatus);

            this.versionRegistro = playlist.version_registro;

            // Cargar información general.
            $('#txtNombrePlaylist').val(playlist.nombre);
            $('#txtDescripcionPlaylist').val(playlist.descripcion || '');

            $('#contadorDescripcionPlaylist').text($('#txtDescripcionPlaylist').val().length);

            // Seleccionar el modo de reproducción correspondiente.
            $('input[name="modoReproduccion"]').filter(function () {
                return Number(this.value) === Number(playlist.id_modo_reproduccion);
            }).prop('checked', true);

            // Recuperar los videos respetando el orden almacenado.
            this.videos = response.Data.filter(item => item.id_playlist_detalle != null).sort((a, b) => Number(a.orden) - Number(b.orden));

            // Iniciamos la renderizacion de videos
            this.renderizarVideos();

            // Configurar encabezado del editor.
            $('#playlistEditorTitulo').text('Editar playlist');

            $('#playlistEditorSubtitulo').text('Modifica la información y el contenido de la playlist.');

            this.modulo.mostrarEditor();

        } catch (error) {

            const mensaje = Alerts.obtenerMensajeError(error).replace(/^(?:Error:\s*)+/i, '').trim();
            Alerts.error(mensaje, 'Editar playlist');

        } finally {

            this.cargandoPlaylist = false;
            $botones.prop('disabled', false);
            StopLoading();

        }

    }

    /**
     * Restablece los campos y libera la información
     * temporal de la playlist anterior.
     */
    limpiarEditor() {

        this.idPlaylist = null;
        this.idEstatusPlaylist = null;
        this.videos = [];

        this.versionRegistro = null;

        $('#txtNombrePlaylist').val('');
        $('#txtDescripcionPlaylist').val('');

        $('#contadorDescripcionPlaylist').text('0');

        $('input[name="modoReproduccion"]')
            .prop('checked', false);

        $('#playlistEditorVideos').empty();

        $('#playlistEditorEmpty').removeClass('d-none');

        $('#playlistEditorTotalVideos').text('0');
        $('#playlistEditorDuracionTotal').text('00:00:00');
        $('#playlistEditorContador').text('0 videos agregados');

    }

    /**
    * Incorpora los videos seleccionados al contenido de la playlist.
    * @param {Array} videos Videos seleccionados desde la biblioteca.
    */
    agregarVideos(videos) {

        if (!Array.isArray(videos) || videos.length === 0) {
            return;
        }

        videos.forEach(video => {

            this.videos.push({
                id_playlist_detalle: null,
                id_archivo: video.id_elemento,
                nombre_archivo: video.nombre,
                duracion_segundos: video.duracion_segundos,
                tamanio_bytes: video.tamanio_bytes,
                extension: video.extension,
                mime_type: video.mime_type,
                orden: this.videos.length + 1
            });

        });

        this.renderizarVideos();

    }


    // ======================================================
    // EVENTOS
    // ======================================================

    /**
     * Registra los eventos propios del editor.
     */
    registrarEventos() {

        $('#btnNuevaPlaylist').on('click', () => {

            this.nuevaPlaylist();

        });

        // Editar una playlist existente.
        $('#playlistCards').on('click', '[data-action="editar"]', async (e) => {

            const $boton = $(e.currentTarget);

            if ($boton.prop('disabled') || this.cargandoPlaylist) {
                return;
            }

            const idPlaylist = Number(
                $boton.closest('.playlist-card')
                    .attr('data-id-playlist')
            );

            await this.editarPlaylist(idPlaylist);

        });

        $('#btnVolverPlaylists, #btnCancelarPlaylist').on('click', () => {

            this.limpiarEditor();
            this.modulo.mostrarListado();

        });

        $('#txtDescripcionPlaylist').on('input', function () {

            const cantidad = $(this).val().length;

            $('#contadorDescripcionPlaylist')
                .text(cantidad);

        });

        // Reproducir un video desde el editor de la playlist.
        $('#playlistEditorVideos').on('click', '[data-action="reproducir"]', (e) => {

                const $boton = $(e.currentTarget);

                if ($boton.prop('disabled')) {
                    return;
                }

                const index = Number($boton.closest('.playlist-video-card').attr('data-index'));

                if (!Number.isSafeInteger(index) || index < 0 || index >= this.videos.length) {

                    Alerts.error('No se encontró el video seleccionado.', 'Vista previa multimedia');
                    return;

                }
                this.modulo.reproducirVideo(
                    this.videos[index]
                );

            }
        );

    }

}