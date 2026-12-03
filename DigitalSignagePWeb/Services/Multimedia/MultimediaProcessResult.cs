namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Representa el resultado de la ejecución de una
    /// herramienta externa de procesamiento multimedia.
    /// </summary>
    public sealed class MultimediaProcessResult
    {
        /// <summary>
        /// Código de salida devuelto por el proceso.
        /// </summary>
        public int ExitCode { get; }

        /// <summary>
        /// Contenido de la salida estándar del proceso.
        /// </summary>
        public string StandardOutput { get; }

        /// <summary>
        /// Contenido de la salida de diagnóstico y errores.
        /// </summary>
        public string StandardError { get; }

        /// <summary>
        /// Tiempo de ejecución del proceso en milisegundos.
        /// </summary>
        public long ElapsedMilliseconds { get; }

        /// <summary>
        /// Indica si el proceso terminó correctamente.
        /// </summary>
        public bool Success => ExitCode == 0;

        /// <summary>
        /// Inicializa el resultado de una ejecución multimedia.
        /// </summary>
        /// <param name="exitCode">Código de salida.</param>
        /// <param name="standardOutput">Salida estándar.</param>
        /// <param name="standardError">Salida de diagnóstico y errores.</param>
        /// <param name="elapsedMilliseconds">Duración de ejecución.</param>
        public MultimediaProcessResult(
            int exitCode,
            string standardOutput,
            string standardError,
            long elapsedMilliseconds)
        {
            ExitCode = exitCode;
            StandardOutput = standardOutput ?? string.Empty;
            StandardError = standardError ?? string.Empty;
            ElapsedMilliseconds = elapsedMilliseconds;
        }
    }
}