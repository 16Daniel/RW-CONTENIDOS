using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Administra la ejecución controlada de FFmpeg y FFprobe,
    /// incluyendo concurrencia, cancelación, tiempos máximos
    /// de ejecución y captura de resultados.
    /// </summary>
    public sealed class MultimediaProcessService
    {
        private readonly MultimediaConfiguration _configuration;

        private static readonly object SynchronizationLock = new object();

        private static SemaphoreSlim _processSemaphore;

        // Límites de captura para evitar un consumo excesivo de memoria.
        private const int MaxOutputCharacters = 1024 * 1024;
        private const int MaxErrorCharacters = 256 * 1024;

        /// <summary>
        /// Inicializa el servicio y el control compartido
        /// de concurrencia de procesos multimedia.
        /// </summary>
        /// <param name="configuration">Configuración multimedia.</param>
        public MultimediaProcessService(MultimediaConfiguration configuration)
        {
            _configuration = configuration
                ?? throw new ArgumentNullException(nameof(configuration));

            lock (SynchronizationLock)
            {
                if (_processSemaphore == null)
                {
                    _processSemaphore = new SemaphoreSlim(
                        _configuration.MaxConcurrentProcesses,
                        _configuration.MaxConcurrentProcesses);
                }
            }
        }

        /// <summary>
        /// Ejecuta FFprobe para analizar archivos multimedia.
        /// </summary>
        /// <param name="argumentos">Argumentos internos de FFprobe.</param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <returns>Resultado de la ejecución.</returns>
        internal Task<MultimediaProcessResult> EjecutarFFprobeAsync(string argumentos, CancellationToken cancellationToken = default(CancellationToken))
        {
            return EjecutarProcesoAsync(
                _configuration.FFprobePath,
                argumentos,
                _configuration.AnalysisTimeoutSeconds,
                cancellationToken);
        }

        /// <summary>
        /// Ejecuta FFprobe procesando su salida línea por línea,
        /// sin almacenar el resultado completo en memoria.
        /// </summary>
        /// <param name="argumentos">Argumentos internos de FFprobe.</param>
        /// <param name="procesarLinea">Acción que procesa cada línea recibida.</param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <returns>Resultado de la ejecución.</returns>
        internal Task<MultimediaProcessResult> EjecutarFFprobeStreamingAsync(string argumentos,Action<string> procesarLinea,CancellationToken cancellationToken = default(CancellationToken))
        {
            if (procesarLinea == null)
            {
                throw new ArgumentNullException(nameof(procesarLinea));
            }

            return EjecutarProcesoAsync(
                _configuration.FFprobePath,
                argumentos,
                _configuration.AnalysisTimeoutSeconds,
                cancellationToken,
                procesarLinea);
        }

        /// <summary>
        /// Ejecuta FFmpeg para analizar o procesar archivos multimedia.
        /// </summary>
        /// <param name="argumentos">Argumentos internos de FFmpeg.</param>
        /// <param name="esProcesamiento">
        /// True para procesamiento multimedia; false para análisis.
        /// </param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <returns>Resultado de la ejecución.</returns>
        internal Task<MultimediaProcessResult> EjecutarFFmpegAsync( string argumentos, bool esProcesamiento, CancellationToken cancellationToken = default(CancellationToken))
        {
            int timeoutSeconds = esProcesamiento ? _configuration.ProcessingTimeoutSeconds : _configuration.AnalysisTimeoutSeconds;

            return EjecutarProcesoAsync(_configuration.FFmpegPath, "-nostdin " + argumentos, timeoutSeconds, cancellationToken);
        }

        /// <summary>
        /// Ejecuta una herramienta multimedia de manera asíncrona,
        /// sin utilizar el intérprete de comandos del sistema operativo.
        /// </summary>
        /// <param name="ejecutable">Ruta absoluta del ejecutable.</param>
        /// <param name="argumentos">Argumentos internos del proceso.</param>
        /// <param name="timeoutSeconds">Tiempo máximo de ejecución.</param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <param name="procesarLinea">Acción opcional para procesar la salida incrementalmente.</param>
        /// <returns>Resultado completo del proceso.</returns>
        private static async Task<MultimediaProcessResult> EjecutarProcesoAsync(string ejecutable, string argumentos, int timeoutSeconds, CancellationToken cancellationToken, Action<string> procesarLinea = null)
        {
            if (!File.Exists(ejecutable))
            {
                throw new FileNotFoundException(
                    "No se encontró el ejecutable multimedia.",
                    ejecutable);
            }

            // Esperar disponibilidad dentro del límite de concurrencia.
            await _processSemaphore.WaitAsync(cancellationToken).ConfigureAwait(false);

            bool liberarSemaphore = true;

            try
            {
                cancellationToken.ThrowIfCancellationRequested();

                Stopwatch stopwatch = Stopwatch.StartNew();

                ProcessStartInfo startInfo = new ProcessStartInfo
                {
                    FileName = ejecutable,
                    Arguments = argumentos,
                    WorkingDirectory = Path.GetDirectoryName(ejecutable),

                    UseShellExecute = false,
                    CreateNoWindow = true,

                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    RedirectStandardInput = true,

                    StandardOutputEncoding = Encoding.UTF8,
                    StandardErrorEncoding = Encoding.UTF8
                };

                using (Process proceso = new Process())
                using (CancellationTokenSource timeoutSource = new CancellationTokenSource())
                using (CancellationTokenSource linkedSource = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, timeoutSource.Token))
                {
                    proceso.StartInfo = startInfo;
                    proceso.EnableRaisingEvents = true;

                    TaskCompletionSource<bool> procesoFinalizado = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);

                    proceso.Exited += (sender, args) =>
                    {
                        procesoFinalizado.TrySetResult(true);
                    };

                    if (!proceso.Start())
                    {
                        throw new InvalidOperationException(
                            $"No fue posible iniciar el proceso: {ejecutable}");
                    }

                    try
                    {
                        // Activar el tiempo máximo configurado.
                        timeoutSource.CancelAfter(
                            TimeSpan.FromSeconds(timeoutSeconds));

                        // Impedir que el proceso espere entradas interactivas.
                        proceso.StandardInput.Close();

                        // Capturar ambas salidas simultáneamente.
                        Task<string> salidaTask = procesarLinea == null
                            ? LeerSalidaAsync(proceso.StandardOutput, MaxOutputCharacters)
                            : ProcesarSalidaIncrementalAsync(proceso.StandardOutput, procesarLinea, linkedSource.Token);
                        Task<string> errorTask = LeerSalidaAsync(proceso.StandardError, MaxErrorCharacters);

                        // Verificar si terminó antes de recibir el evento.
                        if (proceso.HasExited)
                        {
                            procesoFinalizado.TrySetResult(true);
                        }

                        Task ejecucionTask = Task.WhenAll(procesoFinalizado.Task, salidaTask, errorTask);

                        Task cancelacionTask = Task.Delay(Timeout.Infinite, linkedSource.Token);

                        Task tareaFinalizada = await Task.WhenAny( ejecucionTask, cancelacionTask).ConfigureAwait(false);

                        if (tareaFinalizada != ejecucionTask)
                        {
                            // Distinguir cancelación externa de timeout.
                            cancellationToken.ThrowIfCancellationRequested();

                            throw new TimeoutException(
                                $"El proceso {Path.GetFileName(ejecutable)} " +
                                $"superó el tiempo máximo permitido de " +
                                $"{timeoutSeconds} segundos.");
                        }

                        await ejecucionTask.ConfigureAwait(false);

                        stopwatch.Stop();

                        return new MultimediaProcessResult(
                            proceso.ExitCode,
                            await salidaTask.ConfigureAwait(false),
                            await errorTask.ConfigureAwait(false),
                            stopwatch.ElapsedMilliseconds);
                    }
                    finally
                    {
                        // Cancelar la espera auxiliar.
                        linkedSource.Cancel();

                        // No dejar procesos activos después de un error.
                        if (!proceso.HasExited)
                        {
                            liberarSemaphore = false;

                            await TerminarProcesoAsync(
                                proceso,
                                procesoFinalizado.Task,
                                timeoutSeconds).ConfigureAwait(false);

                            liberarSemaphore = true;
                        }
                    }
                }
            }
            finally
            {
                // Liberar el espacio únicamente cuando sea seguro.
                if (liberarSemaphore)
                {
                    _processSemaphore.Release();
                }
            }
        }

        /// <summary>
        /// Lee la salida del proceso de manera incremental,
        /// limitando la cantidad de información almacenada en memoria.
        /// </summary>
        /// <param name="reader">Flujo de salida del proceso.</param>
        /// <param name="maxCharacters">Máximo de caracteres permitidos.</param>
        /// <returns>Contenido completo de la salida capturada.</returns>
        private static async Task<string> LeerSalidaAsync(StreamReader reader, int maxCharacters)
        {
            StringBuilder contenido = new StringBuilder();

            char[] buffer = new char[4096];

            bool limiteExcedido = false;

            int caracteresLeidos;

            while ((caracteresLeidos = await reader.ReadAsync(
                buffer,
                0,
                buffer.Length).ConfigureAwait(false)) > 0)
            {
                int espacioDisponible = maxCharacters - contenido.Length;

                int caracteresPermitidos = Math.Min(espacioDisponible, caracteresLeidos);

                if (caracteresPermitidos > 0)
                {
                    contenido.Append(buffer, 0, caracteresPermitidos);
                }

                if (caracteresPermitidos < caracteresLeidos)
                {
                    limiteExcedido = true;
                }

                // Continuar leyendo para evitar bloquear el proceso,
                // aunque se haya alcanzado el límite de captura.
            }

            if (limiteExcedido)
            {
                throw new InvalidOperationException(
                    "La salida del proceso multimedia superó " +
                    $"el límite permitido de {maxCharacters} caracteres.");
            }

            return contenido.ToString();
        }

        /// <summary>
        /// Procesa la salida del proceso línea por línea,
        /// evitando almacenar todos los resultados en memoria.
        /// </summary>
        /// <param name="reader">Flujo de salida del proceso.</param>
        /// <param name="procesarLinea">Acción de procesamiento.</param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <returns>Cadena vacía, debido a que la salida no se almacena.</returns>
        /// <exception cref="InvalidDataException">
        /// Ocurrió un error durante el procesamiento incremental.
        /// </exception>
        private static async Task<string> ProcesarSalidaIncrementalAsync(StreamReader reader, Action<string> procesarLinea, CancellationToken cancellationToken)
        {
            string linea;
            Exception errorProcesamiento = null;

            while ((linea = await reader.ReadLineAsync()
                .ConfigureAwait(false)) != null)
            {
                cancellationToken.ThrowIfCancellationRequested();

                if (errorProcesamiento != null)
                {
                    continue;
                }

                try
                {
                    procesarLinea(linea);
                }
                catch (Exception ex)
                {
                    // Conservar el error y continuar drenando la salida
                    // para evitar bloquear el proceso multimedia.
                    errorProcesamiento = ex;
                }
            }

            if (errorProcesamiento != null)
            {
                throw new InvalidDataException(
                    "Error durante el procesamiento incremental: " +
                    errorProcesamiento.Message,
                    errorProcesamiento);
            }

            return string.Empty;
        }

        /// <summary>
        /// Solicita la terminación de un proceso multimedia
        /// y verifica que haya finalizado.
        /// </summary>
        /// <param name="proceso">Proceso que se desea terminar.</param>
        /// <param name="procesoFinalizado">Tarea de finalización.</param>
        /// <param name="timeoutSeconds">
        /// Tiempo máximo configurado para la operación.
        /// </param>
        private static async Task TerminarProcesoAsync(Process proceso, Task procesoFinalizado, int timeoutSeconds)
        {
            if (proceso.HasExited)
            {
                return;
            }

            try
            {
                proceso.Kill();
            }
            catch (InvalidOperationException)
            {
                if (!proceso.HasExited)
                {
                    throw;
                }
            }

            if (proceso.HasExited)
            {
                return;
            }

            using (CancellationTokenSource esperaSource = new CancellationTokenSource())
            {
                Task esperaTask = Task.Delay(TimeSpan.FromSeconds(timeoutSeconds), esperaSource.Token);

                Task tareaFinalizada = await Task.WhenAny(procesoFinalizado, esperaTask).ConfigureAwait(false);

                esperaSource.Cancel();

                if (tareaFinalizada != procesoFinalizado && !proceso.HasExited)
                {
                    throw new TimeoutException(
                        "No fue posible confirmar la terminación " +
                        "del proceso multimedia.");
                }
            }
        }
    }
}