class PlaylistEditor {

    constructor(modulo) {

        this.modulo = modulo;

        this.idPlaylist = null;
        this.videos = [];

        this.cargandoPlaylist = false;
        this.idEstatusPlaylist = null;

        this.versionRegistro = null;

        this.retiroVideoEnProceso = false;

        this.sortableVideos = null;

        // Configuración del color de identificación.
        this.colorPredeterminado = '#94A3B8';
        this.colorPlaylist = this.colorPredeterminado;

        // Paleta de colores predefinidos.
        this.coloresPlaylist = [
            '#94A3B8',
            '#EF4444',
            '#F97316',
            '#EAB308',
            '#22C55E'            
        ];

        // Control de operaciones de guardado.
        this.guardandoPlaylist = false;

        this.estadoInicialPlaylist = null;
    }

    /**
     * Inicializa los eventos del editor de playlists.
     */
    async init() {

        this.registrarEventos();

        this.renderizarPaletaColores();
        this.seleccionarColorPlaylist(this.colorPredeterminado);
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
        this.inicializarSortableVideos();
        this.registrarEstadoInicialPlaylist();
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

            Alerts.error('El identificador de la playlist no es válido.', 'Editar playlist');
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
            // Recuperar el color almacenado en SQL Server.
            this.seleccionarColorPlaylist(playlist.color_hex);

            // Actualizar el nombre de la vista previa.
            this.actualizarNombreVistaPrevia();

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
            this.inicializarSortableVideos();
            this.registrarEstadoInicialPlaylist();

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

        // Restablecer las validaciones del formulario.
        this.limpiarValidaciones();

        this.liberarSortableVideos();
        this.idPlaylist = null;
        this.idEstatusPlaylist = null;
        this.videos = [];

        this.versionRegistro = null;

        this.estadoInicialPlaylist = null;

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

        // Restablecer el color y su vista previa.
        this.seleccionarColorPlaylist(this.colorPredeterminado);
        this.actualizarNombreVistaPrevia();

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
    // ADMINISTRACIÓN DE VIDEOS
    // ======================================================

    /**
    * Cambia la posición de un video dentro de la playlist.
    * @param {number} index Posición actual del video.
    * @param {number} direccion -1 para subir, 1 para bajar.
    */
    moverVideo(index, direccion) {

        if (!Number.isSafeInteger(index) || index < 0 || index >= this.videos.length) {
            return;
        }

        if (direccion !== -1 && direccion !== 1) {
            return;
        }

        const nuevaPosicion = index + direccion;

        // Validar los límites independientemente del atributo disabled.
        if (nuevaPosicion < 0 || nuevaPosicion >= this.videos.length) {
            return;
        }

        // Intercambiar las posiciones.
        [this.videos[index], this.videos[nuevaPosicion]] = [this.videos[nuevaPosicion], this.videos[index]];

        const $tarjetas = $('#playlistEditorVideos').children('.playlist-video-card');
        const $actual = $tarjetas.eq(index);
        const $destino = $tarjetas.eq(nuevaPosicion);

        // Mover únicamente la tarjeta correspondiente.
        if (direccion === -1) {
            $actual.insertBefore($destino);
        } else {
            $actual.insertAfter($destino);
        }
        this.actualizarPosicionesVideos();

    }

    /**
    * Sincroniza el orden de los videos con sus tarjetas y controles.
    */
    actualizarPosicionesVideos() {

        const cantidad = this.videos.length;

        // Actualizar el orden en memoria.
        this.videos.forEach((video, index) => {
            video.orden = index + 1;
        });

        // Actualizar las posiciones visibles.
        $('#playlistEditorVideos').children('.playlist-video-card')
            .each((index, elemento) => {

                const $tarjeta = $(elemento);

                $tarjeta.attr('data-index', index);
                $tarjeta.find('.playlist-video-position').text(`Posición ${index + 1}`);
                $tarjeta.find('[data-action="subir"]').prop('disabled', index === 0);
                $tarjeta.find('[data-action="bajar"]').prop('disabled', index === cantidad - 1);

            });

    }

    /**
    * Retira un video de la playlist previa confirmación.
    * No elimina el archivo de la Biblioteca Multimedia.
    * @param {number} index Posición del video.
    */
    async retirarVideo(index) {

        if (this.retiroVideoEnProceso) {
            return;
        }

        if (!Number.isSafeInteger(index) || index < 0 || index >= this.videos.length) {
            return;
        }

        const video = this.videos[index];
        const videosActuales = this.videos;
        this.retiroVideoEnProceso = true;

        try {

            const confirmado = await Alerts.confirm( `¿Deseas retirar "${video.nombre_archivo}" de la playlist?`, 'Retirar video', 'Retirar');

            if (!confirmado) {
                return;
            }

            // Verificar que el editor y el video no hayan cambiado.
            if (this.videos !== videosActuales || this.videos[index] !== video) {

                return;

            }

            this.videos.splice(index, 1);

            $('#playlistEditorVideos').children('.playlist-video-card').eq(index).remove();
            this.actualizarPosicionesVideos();
            this.actualizarResumenVideos();

            $('#playlistEditorEmpty').toggleClass('d-none', this.videos.length > 0);

        } catch (error) {

            const mensaje = Alerts.obtenerMensajeError(error);
            Alerts.error(mensaje, 'Retirar video');

        } finally {

            this.retiroVideoEnProceso = false;

        }

    }

    /**
    * Inicializa el ordenamiento de videos mediante arrastre.
    * Evita generar múltiples instancias de SortableJS.
    */
    inicializarSortableVideos() {

        if (this.sortableVideos !== null) {
            return;
        }

        const contenedor = document.getElementById('playlistEditorVideos');

        if (!contenedor || typeof Sortable === 'undefined') {
            return;
        }

        const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        this.sortableVideos = Sortable.create(contenedor, {

            animation: reducirMovimiento ? 0 : 150,
            handle: '.playlist-video-handle',
            draggable: '.playlist-video-card',
            onEnd: (evento) => {
                this.reordenarVideo(evento.oldIndex, evento.newIndex);
            }
        });
    }

    /**
    * Actualiza el orden de los videos después de un arrastre.
    * @param {number} indexAnterior Posición original.
    * @param {number} indexNuevo Nueva posición.
    */
    reordenarVideo(indexAnterior, indexNuevo) {

        const cantidad = this.videos.length;

        if (!Number.isSafeInteger(indexAnterior) || !Number.isSafeInteger(indexNuevo) || indexAnterior < 0 || indexNuevo < 0 || indexAnterior >= cantidad || indexNuevo >= cantidad) {

            this.renderizarVideos();
            return;

        }

        if (indexAnterior === indexNuevo) {
            return;
        }

        // Extraer el video de su posición original.
        const [video] = this.videos.splice(indexAnterior, 1);
        // Insertar el video en su nueva posición.
        this.videos.splice(indexNuevo, 0, video);
        // Sincronizar posiciones y botones.
        this.actualizarPosicionesVideos();

    }

    /**
    * Destruye la instancia de SortableJS y libera
    * los eventos y referencias asociados al contenedor.
    */
    liberarSortableVideos() {

        if (this.sortableVideos === null) {
            return;
        }

        this.sortableVideos.destroy();
        this.sortableVideos = null;

    }

    // ======================================================
    // COLOR DE IDENTIFICACIÓN
    // ======================================================

    /**
    * Genera las opciones de la paleta de colores.
    * Se ejecuta una sola vez durante la inicialización.
    */
    renderizarPaletaColores() {

        const $contenedor = $('#playlistPaletaColores');
        const fragment = document.createDocumentFragment();

        $contenedor.empty();

        this.coloresPlaylist.forEach(color => {

            const $opcion = $(`
                <button type="button"
                        class="playlist-color-option">
                    <i class="fa-solid fa-check"
                       aria-hidden="true"></i>
                </button>
            `);

            $opcion.attr({
                'data-color': color,
                'title': color,
                'aria-label': `Seleccionar color ${color}`,
                'aria-pressed': 'false'
            });

            $opcion.css('--option-color', color);
            fragment.appendChild($opcion[0]);

        });

        $contenedor.append(fragment);

    }

    /**
    * Establece el color seleccionado y sincroniza
    * los controles visuales del editor.
    *
    * @param {string} color Color hexadecimal seleccionado.
    */
    seleccionarColorPlaylist(color) {

        this.colorPlaylist = this.modulo.normalizarColorPlaylist(color);

        // Sincronizar el selector personalizado.
        $('#txtColorPlaylist').val(this.colorPlaylist);

        // Mostrar el código hexadecimal.
        $('#playlistColorHex').text(this.colorPlaylist);

        // Actualizar la selección de la paleta.
        $('#playlistPaletaColores .playlist-color-option').each((index, elemento) => {

            const $opcion = $(elemento);
            const seleccionado = $opcion.attr('data-color') === this.colorPlaylist;
            $opcion.toggleClass('selected', seleccionado);
            $opcion.attr('aria-pressed', String(seleccionado));

        });

        // Actualizar el borde de la vista previa.
        $('#playlistColorPreview').css('--playlist-color', this.colorPlaylist);

    }

    /**
    * Actualiza el nombre mostrado en la vista previa.
    */
    actualizarNombreVistaPrevia() {

        const nombre = $('#txtNombrePlaylist').val().trim();
        $('#playlistColorPreviewNombre').text(nombre || 'Mi playlist');

    }

    // ======================================================
    // VALIDACIÓN Y GUARDADO DE PLAYLISTS
    // ======================================================

    /**
    * Valida los campos de información general de la playlist.
    * Sincroniza las validaciones de JavaScript con Bootstrap.
    *
    * @returns {boolean} Indica si los campos son válidos.
    */
    validarInformacionGeneral() {

        const formulario = document.getElementById('formInfoPlaylist');
        const nombre = $('#txtNombrePlaylist').val().trim();
        const descripcion = $('#txtDescripcionPlaylist').val();
        const $modoSeleccionado = $('#playlistModosReproduccion input[name="modoReproduccion"]:checked');

        const idModoReproduccion = Number(
            $modoSeleccionado.val()
        );

        // Validar nombre obligatorio y longitud máxima.
        const nombreValido = nombre.length > 0 && nombre.length <= 200;

        // Validar longitud de la descripción.
        const descripcionValida = descripcion.length <= 500;

        // Validar selección y existencia del modo de reproducción.
        const modoValido = $modoSeleccionado.length === 1 && Number.isSafeInteger(idModoReproduccion) && idModoReproduccion > 0 &&
            this.modulo.modosReproduccion.some(item =>
                Number(item.id_modo_reproduccion) === idModoReproduccion
            );

        // Validar el color obligatorio y su formato hexadecimal.
        const colorValido = typeof this.colorPlaylist === 'string' && this.colorPlaylist.length === 7 && /^#[0-9a-fA-F]{6}$/.test(this.colorPlaylist) && $('#txtColorPlaylist').val().toUpperCase() === this.colorPlaylist.toUpperCase();

        // Sincronizar las validaciones con los controles HTML.
        document.getElementById('txtNombrePlaylist').setCustomValidity(nombreValido ? '' : 'Nombre inválido.');
        document.getElementById('txtDescripcionPlaylist').setCustomValidity(descripcionValida ? '' : 'Descripción inválida.');
        document.getElementById('txtColorPlaylist').setCustomValidity(colorValido ? '' : 'Color inválido.');

        // Mostrar los mensajes de los controles personalizados.
        $('#playlistErrorModo').toggleClass('d-block', !modoValido);
        $('#playlistErrorColor').toggleClass('d-block', !colorValido);

        // Activar los indicadores visuales de Bootstrap.
        formulario.classList.add('was-validated');

        // Ejecutar también las validaciones nativas.
        const formularioValido = formulario.checkValidity();

        return nombreValido && descripcionValida && modoValido && colorValido && formularioValido;

    }

    /**
    * Valida el formulario y las reglas de negocio
    * necesarias para registrar o actualizar una playlist.
    *
    * @returns {boolean} Indica si se permite el guardado.
    */
    ValidacionFormularios() {

        // Impedir operaciones simultáneas.
        if (this.guardandoPlaylist || this.cargandoPlaylist) {
            return false;
        }

        // Validar los campos de información general.
        if (!this.validarInformacionGeneral()) {
            Alerts.warning('Revisa los campos de información general de la playlist.', 'Guardar playlist');
            return false;
        }

        // Validar la estructura del contenido multimedia.
        if (!Array.isArray(this.videos)) {
            Alerts.error('La información del contenido multimedia no es válida.', 'Guardar playlist');
            return false;
        }

        // Validaciones correspondientes a una playlist existente.
        if (this.idPlaylist !== null) {

            // Validar el identificador de la playlist.
            if (!Number.isSafeInteger(this.idPlaylist) || this.idPlaylist <= 0) {
                Alerts.error('El identificador de la playlist no es válido.', 'Guardar playlist');
                return false;
            }

            // Validar la versión original del registro.
            if (typeof this.versionRegistro !== 'string' || this.versionRegistro.length !== 18 || !/^0x[0-9a-fA-F]{16}$/.test(this.versionRegistro)) {
                Alerts.error('La versión de la playlist no es válida. Vuelve a abrir el editor.', 'Guardar playlist');
                return false;
            }

            // Recuperar el estatus desde el catálogo disponible.
            const estatus = this.modulo.estatus.find(item => Number(item.id_estatus) === Number(this.idEstatusPlaylist));

            if (!estatus) {

                Alerts.error('No se encontró el estatus de la playlist.', 'Guardar playlist');
                return false;

            }

            const esActivo = this.modulo.normalizarTexto(estatus.estatus) === 'activo';

            // Una playlist activa debe contener videos.
            if (esActivo && this.videos.length === 0) {
                Alerts.warning('Una playlist activa debe contener al menos un video.', 'Guardar playlist');
                return false;
            }

        }

        // Validar los identificadores de los archivos multimedia.
        const videosValidos = this.videos.every(video => {

            if (!video) {
                return false;
            }
            const idArchivo = String(video.id_archivo ?? '');
            return /^[1-9]\d*$/.test(idArchivo) && Number.isSafeInteger(Number(idArchivo));

        });

        if (!videosValidos) {

            Alerts.error('La playlist contiene identificadores de videos inválidos.', 'Guardar playlist');
            return false;

        }
        return true;
    }

    /**
    * Bloquea o desbloquea las interacciones del editor
    * durante una operación de guardado.
    *
    * @param {boolean} bloquear Indica si se bloquea el editor.
    */
    bloquearEditor(bloquear) {

        const editor = document.getElementById('playlistVistaEditor');
        editor.inert = bloquear;
        $('#btnGuardarPlaylist').prop('disabled', bloquear);

        // Impedir el ordenamiento mediante arrastre.
        if (this.sortableVideos) {
            this.sortableVideos.option('disabled', bloquear);
        }

    }

    /**
    * Registra o actualiza una playlist mediante el backend.
    *
    * Conserva el orden de los videos, el color de identificación
    * y la versión original del registro para la concurrencia.
    *
    * @returns {Promise<void>}
    */
    async guardarPlaylist() {

        // Impedir solicitudes duplicadas.
        if (this.guardandoPlaylist || this.cargandoPlaylist) {
            return;
        }

        // Validar el formulario y las reglas de negocio.
        if (!this.ValidacionFormularios()) {
            return;
        }

        // Preparar la información que recibirá el Controller.
        const datos = {

            id_playlist: this.idPlaylist,
            nombre: $('#txtNombrePlaylist').val().trim(),
            descripcion: $('#txtDescripcionPlaylist').val().trim(),
            id_modo_reproduccion: Number($('#playlistModosReproduccion input[name="modoReproduccion"]:checked').val()),
            archivos_json: JSON.stringify(this.videos.map(video => Number(video.id_archivo))),
            version_registro: this.versionRegistro,
            color_hex: this.colorPlaylist.toUpperCase()

        };

        this.guardandoPlaylist = true;
        let guardadoCorrectamente = false;

        try {

            this.bloquearEditor(true);

            Loading();

            // Registrar o actualizar la playlist.
            const response = await $.ajax({
                url: this.modulo.$modulo.attr('GuardarPlaylist'),
                type: 'POST',
                dataType: 'json',
                data: datos
            });

            // Validar la respuesta del Controller.
            if (response.Status !== 'OK') {
                throw new Error(response.Message);
            }

            guardadoCorrectamente = true;

            // Limpiar el editor y liberar sus recursos.
            this.limpiarEditor();

            // Regresar al listado de playlists.
            this.modulo.mostrarListado();

            StopLoading();

            // Recuperar la información actualizada desde SQL Server.
            await this.modulo.cargarPlaylists();

            // Notificar el resultado de la operación.
            Alerts.success(response.Message, 'Guardar playlist');

        } catch (error) {

            const mensaje = Alerts.obtenerMensajeError(error).replace(/^(?:Error:\s*)+/i, '').trim();
            Alerts.error(guardadoCorrectamente ? `La playlist fue guardada, pero ocurrió un error posterior: ${mensaje}` : mensaje, 'Guardar playlist');

        } finally {

            // Liberar el bloqueo incluso cuando ocurra un error.
            this.guardandoPlaylist = false;
            this.bloquearEditor(false);
            StopLoading();

        }

    }

    /**
    * Restablece los indicadores y mensajes de validación
    * del formulario de información general.
    */
    limpiarValidaciones() {

        $('#formInfoPlaylist').removeClass('was-validated');
        document.getElementById('txtNombrePlaylist').setCustomValidity('');
        document.getElementById('txtDescripcionPlaylist').setCustomValidity('');
        document.getElementById('txtColorPlaylist').setCustomValidity('');
        $('#playlistErrorModo, #playlistErrorColor').removeClass('d-block');

    }

    /**
    * Obtiene una representación del estado actual de la playlist.
    * Permite detectar modificaciones en la información y los videos.
    *
    * @returns {string} Estado serializado de la playlist.
    */
    obtenerEstadoPlaylist() {

        return JSON.stringify({
            nombre: $('#txtNombrePlaylist').val().trim(),
            descripcion: $('#txtDescripcionPlaylist').val().trim(),
            idModoReproduccion: Number($('input[name="modoReproduccion"]:checked').val()) || null,
            color: this.colorPlaylist,
            videos: this.videos.map(video => String(video.id_archivo))
        });

    }

    /**
    * Registra el estado inicial de la playlist.
    */
    registrarEstadoInicialPlaylist() {

        this.estadoInicialPlaylist = this.obtenerEstadoPlaylist();

    }

    /**
    * Determina si existen modificaciones sin guardar.
    *
    * @returns {boolean} Indica si existen cambios pendientes.
    */
    tieneCambiosSinGuardar() {

        if (this.estadoInicialPlaylist === null) {
            return false;
        }

        return this.estadoInicialPlaylist !== this.obtenerEstadoPlaylist();

    }

    /**
     * Gestiona la salida del editor y solicita confirmación
     * cuando existen modificaciones sin guardar.
     *
     * @returns {Promise<void>}
     */
    async salirEditor() {

        if (this.guardandoPlaylist || this.cargandoPlaylist) {
            return;
        }

        if (this.tieneCambiosSinGuardar()) {

            const confirmado = await Alerts.confirm(
                'Existen cambios sin guardar. Si sales del editor, se perderán las modificaciones realizadas.',
                '¿Descartar cambios?',
                'Descartar cambios'
            );

            if (!confirmado) {
                return;
            }

        }

        this.limpiarEditor();
        this.modulo.mostrarListado();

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

        // Regresar al listado de playlists.
        $('#btnVolverPlaylists, #btnCancelarPlaylist').on('click', async (e) => {

            if ($(e.currentTarget).prop('disabled') || this.guardandoPlaylist || this.cargandoPlaylist) {
                return;
            }

            await this.salirEditor();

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

        });

        // Cambiar la posición de un video mediante las flechas.
        $('#playlistEditorVideos').on('click', '[data-action="subir"], [data-action="bajar"]', (e) => {

                const $boton = $(e.currentTarget);
                if ($boton.prop('disabled')) {
                    return;
                }
                const index = Number($boton.closest('.playlist-video-card').attr('data-index'));
                const direccion = $boton.attr('data-action') === 'subir' ? -1 : 1;
                this.moverVideo(index, direccion);

        });

        // Retirar un video de la playlist.
        $('#playlistEditorVideos').on('click', '[data-action="retirar"]', async (e) => {

            const $boton = $(e.currentTarget);

            if ($boton.prop('disabled') ||
                this.retiroVideoEnProceso) {

                return;

            }

            const index = Number(
                $boton.closest('.playlist-video-card')
                    .attr('data-index')
            );

            await this.retirarVideo(index);

        });

        // Seleccionar un color de la paleta.
        $('#playlistPaletaColores').on('click', '.playlist-color-option', (e) => {

                const $opcion = $(e.currentTarget);

                if ($opcion.prop('disabled')) {
                    return;
                }

                this.seleccionarColorPlaylist(
                    $opcion.attr('data-color')
                );

        });

        // Seleccionar un color personalizado.
        $('#txtColorPlaylist').on('input', (e) => {

            this.seleccionarColorPlaylist(e.currentTarget.value);

        });

        // Actualizar el nombre de la vista previa.
        $('#txtNombrePlaylist').on('input', () => {

            this.actualizarNombreVistaPrevia();

        });

        // Registrar o actualizar la playlist.
        $('#btnGuardarPlaylist').on('click', async (e) => {

            if ($(e.currentTarget).prop('disabled') || this.guardandoPlaylist || this.cargandoPlaylist) {
                return;
            }
            await this.guardarPlaylist();

        });

        // Administrar el envío del formulario desde JavaScript.
        $('#formInfoPlaylist').on('submit', (e) => {
            e.preventDefault();
        });

        // Actualizar las validaciones después del primer intento de guardado.
        $('#formInfoPlaylist').on('input change', 'input, textarea', () => {

            if (this.guardandoPlaylist) {
                return;
            }

            if ($('#formInfoPlaylist').hasClass('was-validated')) {

                this.validarInformacionGeneral();

            }

        });

        // Actualizar la validación cuando el formulario ya fue validado.
        if ($('#formInfoPlaylist').hasClass('was-validated')) {

            this.validarInformacionGeneral();

        }


    }

}