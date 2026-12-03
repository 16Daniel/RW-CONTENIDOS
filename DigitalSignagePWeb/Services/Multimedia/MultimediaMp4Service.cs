using System;
using System.IO;
using System.Text;
using System.Collections.Generic;
using System.Globalization;
using System.Threading;
using System.Threading.Tasks;

namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Analiza la estructura interna de archivos MP4
    /// sin modificar su contenido original.
    /// </summary>
    public sealed class MultimediaMp4Service
    {
        /// <summary>
        /// Comprueba si el bloque de metadatos moov
        /// se encuentra antes del primer bloque mdat.
        /// </summary>
        /// <param name="rutaArchivo">Ruta absoluta del archivo MP4.</param>
        /// <returns>
        /// True si el archivo cuenta con Faststart.
        /// </returns>
        /// <exception cref="InvalidDataException">
        /// La estructura del contenedor es inválida.
        /// </exception>
        public bool ValidarFaststart(string rutaArchivo)
        {
            if (string.IsNullOrWhiteSpace(rutaArchivo))
            {
                throw new ArgumentException(
                    "La ruta del archivo MP4 es obligatoria.",
                    nameof(rutaArchivo));
            }

            if (!File.Exists(rutaArchivo))
            {
                throw new FileNotFoundException(
                    "No se encontró el archivo MP4.",
                    rutaArchivo);
            }

            using (FileStream stream = new FileStream(
                rutaArchivo,
                FileMode.Open,
                FileAccess.Read,
                FileShare.Read))
            using (BinaryReader reader = new BinaryReader(stream))
            {
                long? posicionMoov = null;
                long? posicionMdat = null;

                while (stream.Position < stream.Length)
                {
                    long posicionBloque = stream.Position;
                    long bytesDisponibles = stream.Length - posicionBloque;

                    if (bytesDisponibles < 8)
                    {
                        throw new InvalidDataException(
                            "El MP4 contiene una cabecera incompleta.");
                    }

                    ulong tamanioBloque = LeerEnteroBigEndian(reader, 4);

                    string tipoBloque = Encoding.ASCII.GetString(reader.ReadBytes(4));

                    int tamanioCabecera = 8;

                    // Bloques con tamaño extendido de 64 bits.
                    if (tamanioBloque == 1)
                    {
                        tamanioBloque = LeerEnteroBigEndian(reader, 8);
                        tamanioCabecera = 16;
                    }
                    // El bloque ocupa el resto del archivo.
                    else if (tamanioBloque == 0)
                    {
                        tamanioBloque = (ulong)bytesDisponibles;
                    }

                    // Los bloques UUID incluyen 16 bytes adicionales.
                    if (tipoBloque == "uuid")
                    {
                        tamanioCabecera += 16;
                    }

                    if (tamanioBloque < (ulong)tamanioCabecera || tamanioBloque > (ulong)bytesDisponibles)
                    {
                        throw new InvalidDataException(
                            $"El bloque '{tipoBloque}' del MP4 " +
                            $"contiene un tamaño inválido.");
                    }

                    if (tipoBloque == "moov" && !posicionMoov.HasValue)
                    {
                        posicionMoov = posicionBloque;
                    }

                    if (tipoBloque == "mdat" && !posicionMdat.HasValue)
                    {
                        posicionMdat = posicionBloque;
                    }

                    // Avanzar al siguiente bloque sin cargar
                    // el contenido multimedia en memoria.
                    stream.Position = posicionBloque + (long)tamanioBloque;
                }

                if (!posicionMoov.HasValue)
                {
                    throw new InvalidDataException(
                        "El MP4 no contiene el bloque moov.");
                }

                if (!posicionMdat.HasValue)
                {
                    throw new InvalidDataException(
                        "El MP4 no contiene el bloque mdat.");
                }

                return posicionMoov.Value < posicionMdat.Value;
            }
        }

        /// <summary>
        /// Calcula el bitrate pico de video mediante una ventana
        /// deslizante de tiempo, utilizando los paquetes de FFprobe.
        /// </summary>
        /// <param name="rutaArchivo">Ruta absoluta del archivo MP4.</param>
        /// <param name="processService">Servicio de procesos multimedia.</param>
        /// <param name="ventanaSegundos">
        /// Duración de la ventana obtenida de la configuración SQL.
        /// </param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <returns>Bitrate pico de video expresado en kbps.</returns>
        /// <exception cref="InvalidDataException">
        /// No fue posible obtener paquetes de video válidos.
        /// </exception>
        public async Task<decimal> ObtenerBitratePicoAsync(string rutaArchivo, MultimediaProcessService processService, int ventanaSegundos, CancellationToken cancellationToken = default(CancellationToken))
        {
            if (string.IsNullOrWhiteSpace(rutaArchivo))
            {
                throw new ArgumentException(
                    "La ruta del archivo MP4 es obligatoria.",
                    nameof(rutaArchivo));
            }

            if (!File.Exists(rutaArchivo))
            {
                throw new FileNotFoundException(
                    "No se encontró el archivo MP4.",
                    rutaArchivo);
            }

            if (processService == null)
            {
                throw new ArgumentNullException(nameof(processService));
            }

            if (ventanaSegundos <= 0)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(ventanaSegundos),
                    "La ventana de bitrate debe ser mayor que cero.");
            }

            rutaArchivo = Path.GetFullPath(rutaArchivo);

            // Mantener únicamente los paquetes de la ventana actual.
            var paquetes = new Queue<KeyValuePair<decimal, long>>();

            long bytesVentana = 0;
            long bytesMaximos = 0;
            long totalPaquetes = 0;

            decimal? ultimoTiempo = null;

            string argumentos =
                "-hide_banner -v error " +
                "-protocol_whitelist file " +
                "-select_streams V:0 " +
                "-show_packets " +
                "-show_entries packet=dts_time,size " +
                "-of compact=p=0:nk=0 " +
                $"-i \"{rutaArchivo}\"";

            MultimediaProcessResult resultado =
                await processService.EjecutarFFprobeStreamingAsync(argumentos, linea =>
                    {
                        if (string.IsNullOrWhiteSpace(linea))
                        {
                            return;
                        }

                        decimal tiempo;
                        long tamanio;

                        ObtenerDatosPaquete(linea, out tiempo, out tamanio);

                        // Los paquetes deben mantener el orden temporal DTS.
                        if (ultimoTiempo.HasValue &&
                            tiempo < ultimoTiempo.Value)
                        {
                            throw new InvalidDataException(
                                "Se detectaron paquetes de video " +
                                "con tiempos DTS fuera de orden.");
                        }

                        ultimoTiempo = tiempo;

                        // Retirar paquetes que quedaron fuera de la ventana.
                        while (paquetes.Count > 0 &&
                               tiempo - paquetes.Peek().Key >= ventanaSegundos)
                        {
                            bytesVentana -= paquetes.Dequeue().Value;
                        }

                        paquetes.Enqueue(
                            new KeyValuePair<decimal, long>(
                                tiempo,
                                tamanio));

                        bytesVentana = checked(bytesVentana + tamanio);

                        if (bytesVentana > bytesMaximos)
                        {
                            bytesMaximos = bytesVentana;
                        }

                        totalPaquetes++;
                    },
                    cancellationToken).ConfigureAwait(false);

            if (!resultado.Success ||
                !string.IsNullOrWhiteSpace(resultado.StandardError))
            {
                throw new InvalidDataException(
                    "No fue posible calcular el bitrate pico. " +
                    $"Código de salida: {resultado.ExitCode}. " +
                    resultado.StandardError);
            }

            if (totalPaquetes == 0 || bytesMaximos <= 0)
            {
                throw new InvalidDataException(
                    "FFprobe no devolvió paquetes de video válidos.");
            }

            // Convertir bytes a bits y posteriormente a kilobits por segundo.
            decimal bitratePico =
                (bytesMaximos * 8m) / ventanaSegundos / 1000m;

            return Math.Round(
                bitratePico,
                3,
                MidpointRounding.AwayFromZero);
        }

        /// <summary>
        /// Lee un entero sin signo almacenado en formato Big Endian.
        /// </summary>
        /// <param name="reader">Lector del archivo.</param>
        /// <param name="cantidadBytes">Cantidad de bytes a leer.</param>
        /// <returns>Valor numérico obtenido.</returns>
        private static ulong LeerEnteroBigEndian(BinaryReader reader, int cantidadBytes)
        {
            ulong resultado = 0;

            for (int i = 0; i < cantidadBytes; i++)
            {
                resultado = (resultado << 8) | reader.ReadByte();
            }

            return resultado;
        }

        /// <summary>
        /// Extrae el tiempo DTS y el tamaño en bytes
        /// de un paquete de video.
        /// </summary>
        /// <param name="linea">Línea devuelta por FFprobe.</param>
        /// <param name="tiempo">Tiempo DTS expresado en segundos.</param>
        /// <param name="tamanio">Tamaño del paquete en bytes.</param>
        /// <exception cref="InvalidDataException">
        /// El paquete contiene información inválida o incompleta.
        /// </exception>
        private static void ObtenerDatosPaquete(string linea, out decimal tiempo, out long tamanio)
        {
            tiempo = 0;
            tamanio = 0;

            bool tiempoValido = false;
            bool tamanioValido = false;

            string[] campos = linea.Split('|');

            foreach (string campo in campos)
            {
                if (campo.StartsWith(
                    "dts_time=",
                    StringComparison.Ordinal))
                {
                    tiempoValido = decimal.TryParse(
                        campo.Substring("dts_time=".Length),
                        NumberStyles.Float,
                        CultureInfo.InvariantCulture,
                        out tiempo);
                }
                else if (campo.StartsWith(
                    "size=",
                    StringComparison.Ordinal))
                {
                    tamanioValido = long.TryParse(
                        campo.Substring("size=".Length),
                        NumberStyles.Integer,
                        CultureInfo.InvariantCulture,
                        out tamanio);
                }
            }

            if (!tiempoValido || !tamanioValido || tamanio <= 0)
            {
                throw new InvalidDataException(
                    "El paquete de video contiene datos inválidos: " +
                    linea);
            }
        }
    }
}