using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Administra la generación y recuperación de miniaturas
    /// persistentes de imágenes y videos.
    /// </summary>
    public sealed class MultimediaThumbnailService
    {
        private readonly MultimediaConfiguration _configuration;
        private readonly MultimediaStorageService _storageService;
        private readonly MultimediaProcessService _processService;

        // Limitar la generación simultánea por instancia.
        private static readonly SemaphoreSlim ThumbnailSemaphore =
            new SemaphoreSlim(1, 1);

        private const int AnchoMaximo = 320;
        private const int AltoMaximo = 180;
        private const int TiempoMaximoSegundos = 15;

        /// <summary>
        /// Inicializa los servicios requeridos para generar miniaturas.
        /// </summary>
        /// <param name="configuration">Configuración multimedia.</param>
        /// <param name="storageService">Servicio de almacenamiento.</param>
        /// <param name="processService">Servicio de procesamiento.</param>
        public MultimediaThumbnailService(
            MultimediaConfiguration configuration,
            MultimediaStorageService storageService,
            MultimediaProcessService processService)
        {
            _configuration = configuration
                ?? throw new ArgumentNullException(nameof(configuration));

            _storageService = storageService
                ?? throw new ArgumentNullException(nameof(storageService));

            _processService = processService
                ?? throw new ArgumentNullException(nameof(processService));
        }

        /// <summary>
        /// Recupera una miniatura existente o genera una nueva
        /// cuando todavía no se encuentra disponible.
        /// </summary>
        /// <param name="nombreFisico">Nombre físico del archivo original.</param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <returns>Ruta absoluta de la miniatura JPEG.</returns>
        public async Task<string> ObtenerMiniaturaAsync(string nombreFisico, CancellationToken cancellationToken = default(CancellationToken))
        {
            string rutaOriginal =
                _storageService.ObtenerRutaDefinitiva(nombreFisico);

            string rutaMiniatura =
                _storageService.ObtenerRutaMiniatura(nombreFisico);

            // Verificar la disponibilidad del archivo original.
            if (!File.Exists(rutaOriginal))
            {
                throw new FileNotFoundException(
                    "No se encontró el archivo multimedia original.",
                    rutaOriginal);
            }

            // Recuperar directamente una miniatura existente.
            if (File.Exists(rutaMiniatura))
            {
                return rutaMiniatura;
            }

            using (CancellationTokenSource timeoutSource =
                CancellationTokenSource.CreateLinkedTokenSource(
                    cancellationToken))
            {
                timeoutSource.CancelAfter(
                    TimeSpan.FromSeconds(TiempoMaximoSegundos));

                await ThumbnailSemaphore.WaitAsync(
                    timeoutSource.Token).ConfigureAwait(false);

                string rutaTemporal = null;

                try
                {
                    // Evitar generar nuevamente una miniatura
                    // publicada por otra solicitud.
                    if (File.Exists(rutaMiniatura))
                    {
                        return rutaMiniatura;
                    }

                    Directory.CreateDirectory(
                        _configuration.ThumbnailsPath);

                    rutaTemporal = Path.Combine(
                        _configuration.ThumbnailsPath,
                        $"{Guid.NewGuid():N}.tmp.jpg");

                    // Identificar si el archivo corresponde a un video.
                    bool esVideo = string.Equals(
                        Path.GetExtension(nombreFisico),
                        ".mp4",
                        StringComparison.OrdinalIgnoreCase);

                    // Reducir la resolución conservando la proporción original.
                    string filtro =
                        $"scale=w='min({AnchoMaximo},iw)':" +
                        $"h='min({AltoMaximo},ih)':" +
                        "force_original_aspect_ratio=decrease";

                    // Para videos, seleccionar un fotograma representativo
                    // de los primeros 150 fotogramas disponibles.
                    if (esVideo)
                    {
                        filtro += ",thumbnail=150";
                    }

                    // Generar una única miniatura limitando los recursos utilizados.
                    string argumentos =
                        "-hide_banner -loglevel error " +
                        "-threads 1 -filter_threads 1 " +
                        $"-i \"{rutaOriginal}\" " +
                        "-map 0:v:0 -an -sn -dn " +
                        "-frames:v 1 " +
                        $"-vf \"{filtro}\" " +
                        "-c:v mjpeg -threads 1 -q:v 4 " +
                        $"\"{rutaTemporal}\"";

                    var resultado =
                        await _processService.EjecutarFFmpegAsync(
                            argumentos,
                            true,
                            timeoutSource.Token).ConfigureAwait(false);

                    if (resultado.ExitCode != 0)
                    {
                        throw new InvalidOperationException(
                            "No fue posible generar la miniatura. " +
                            $"Código: {resultado.ExitCode}. " +
                            $"Detalle: {resultado.StandardError}");
                    }

                    // Comprobar que el archivo generado no esté vacío.
                    if (!File.Exists(rutaTemporal) ||
                        new FileInfo(rutaTemporal).Length == 0)
                    {
                        throw new IOException(
                            "FFmpeg no generó una miniatura válida.");
                    }

                    timeoutSource.Token.ThrowIfCancellationRequested();

                    // Publicar la miniatura únicamente cuando
                    // haya finalizado correctamente su generación.
                    try
                    {
                        File.Move(rutaTemporal, rutaMiniatura);
                    }
                    catch (IOException)
                    {
                        // Otra instancia pudo publicar la miniatura.
                        if (!File.Exists(rutaMiniatura))
                        {
                            throw;
                        }
                    }

                    return rutaMiniatura;
                }
                finally
                {
                    try
                    {
                        // Limpiar archivos temporales no publicados.
                        if (rutaTemporal != null)
                        {
                            File.Delete(rutaTemporal);
                        }
                    }
                    catch (Exception ex)
                    {
                        Trace.TraceError(
                            $"Error al limpiar miniatura temporal: {ex}");
                    }
                    finally
                    {
                        ThumbnailSemaphore.Release();
                    }
                }
            }
        }
    }
}