using DigitalSignagePWeb.Models;
using System;
using System.IO;
using System.Threading;

namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Obtiene las características MPEG de archivos MP3
    /// mediante la lectura de sus cabeceras de audio,
    /// sin decodificar ni modificar el contenido.
    /// </summary>
    public sealed class MultimediaMp3Service
    {
        private static readonly int[] BitratesMpeg1 =
        {
            0, 32, 40, 48, 56, 64, 80, 96,
            112, 128, 160, 192, 224, 256, 320, 0
        };

        private static readonly int[] BitratesMpeg2 =
        {
            0, 8, 16, 24, 32, 40, 48, 56,
            64, 80, 96, 112, 128, 144, 160, 0
        };

        private static readonly int[] FrecuenciasMpeg1 =
        {
            44100, 48000, 32000
        };

        /// <summary>
        /// Obtiene la versión MPEG, capa y modo de bitrate
        /// mediante la lectura secuencial de frames MP3.
        /// </summary>
        /// <param name="rutaArchivo">Ruta física del archivo.</param>
        /// <param name="metadata">Modelo que recibirá los resultados.</param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        public void ObtenerCaracteristicas(string rutaArchivo, MultimediaMetadata metadata, CancellationToken cancellationToken = default(CancellationToken))
        {
            if (metadata == null)
            {
                throw new ArgumentNullException(nameof(metadata));
            }

            using (var archivo = new FileStream(rutaArchivo, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                long inicio = ObtenerInicioAudio(archivo);
                long fin = ObtenerFinAudio(archivo);

                archivo.Position = inicio;

                byte[] cabecera = new byte[4];

                int totalFrames = 0;
                int? bitrateAnterior = null;
                int? versionAnterior = null;

                bool bitrateVariable = false;
                bool indicadorVbr = false;

                while (archivo.Position < fin)
                {
                    cancellationToken.ThrowIfCancellationRequested();

                    long posicionFrame = archivo.Position;

                    if (fin - posicionFrame < 4 || archivo.Read(cabecera, 0, 4) != 4)
                    {
                        throw new InvalidDataException(
                            "Se encontró una cabecera MPEG incompleta.");
                    }

                    uint encabezado = ((uint)cabecera[0] << 24) | ((uint)cabecera[1] << 16) | ((uint)cabecera[2] << 8) | cabecera[3];

                    // Comprobar los bits de sincronización MPEG.
                    if ((encabezado & 0xFFE00000u) != 0xFFE00000u)
                    {
                        throw new InvalidDataException(
                            $"Cabecera MPEG inválida en la posición " +
                            $"{posicionFrame} del archivo.");
                    }

                    int version = (int)((encabezado >> 19) & 3);
                    int capa = (int)((encabezado >> 17) & 3);
                    int indiceBitrate = (int)((encabezado >> 12) & 15);
                    int indiceFrecuencia = (int)((encabezado >> 10) & 3);
                    int padding = (int)((encabezado >> 9) & 1);

                    if (version == 1 || capa == 0 || indiceFrecuencia == 3 || indiceBitrate == 0 || indiceBitrate == 15)
                    {
                        throw new InvalidDataException(
                            $"Parámetros MPEG inválidos o no soportados " +
                            $"en la posición {posicionFrame}.");
                    }

                    if (capa != 1)
                    {
                        throw new InvalidDataException(
                            $"Capa MPEG detectada: " +
                            $"{(capa == 2 ? "II" : "I")}. " +
                            "El analizador MP3 requiere Layer III.");
                    }

                    string versionMpeg = version == 3 ? "MPEG-1" : version == 2 ? "MPEG-2" : "MPEG-2.5";

                    if (versionAnterior.HasValue && versionAnterior.Value != version)
                    {
                        throw new InvalidDataException(
                            "El archivo contiene distintas versiones MPEG.");
                    }

                    versionAnterior = version;

                    int bitrate = version == 3 ? BitratesMpeg1[indiceBitrate] : BitratesMpeg2[indiceBitrate];

                    int frecuencia = FrecuenciasMpeg1[indiceFrecuencia];

                    if (version == 2)
                    {
                        frecuencia /= 2;
                    }
                    else if (version == 0)
                    {
                        frecuencia /= 4;
                    }

                    int longitudFrame = ((version == 3 ? 144000 : 72000) * bitrate / frecuencia) + padding;

                    if (longitudFrame < 4 || longitudFrame > fin - posicionFrame)
                    {
                        throw new InvalidDataException(
                            $"Frame MPEG incompleto en la posición " +
                            $"{posicionFrame}.");
                    }

                    bool frameInformativo = false;

                    if (totalFrames == 0)
                    {
                        metadata.VersionMpegAudio = versionMpeg;
                        metadata.CapaMpegAudio = "III";

                        string indicador = ObtenerIndicadorBitrate(archivo, posicionFrame, longitudFrame, encabezado, version);

                        indicadorVbr = indicador == "Xing" || indicador == "VBRI";

                        frameInformativo = indicadorVbr || indicador == "Info";
                    }

                    // No considerar el frame informativo inicial
                    // como un frame de audio para determinar CBR/VBR.
                    if (!frameInformativo)
                    {
                        if (bitrateAnterior.HasValue && bitrateAnterior.Value != bitrate)
                        {
                            bitrateVariable = true;
                        }

                        bitrateAnterior = bitrate;
                    }

                    totalFrames++;

                    // Avanzar directamente al siguiente frame.
                    archivo.Position = posicionFrame + longitudFrame;
                }

                if (totalFrames == 0 || !bitrateAnterior.HasValue)
                {
                    throw new InvalidDataException(
                        "No se encontraron frames de audio MP3 válidos.");
                }

                metadata.ModoBitrateAudio = bitrateVariable || indicadorVbr
                        ? "VBR"
                        : "CBR";
            }
        }

        /// <summary>
        /// Localiza el inicio del audio después de las
        /// etiquetas ID3v2, incluyendo sus portadas.
        /// </summary>
        private static long ObtenerInicioAudio(FileStream archivo)
        {
            archivo.Position = 0;

            byte[] cabecera = new byte[10];

            while (archivo.Length - archivo.Position >= 10)
            {
                long posicion = archivo.Position;

                if (archivo.Read(cabecera, 0, 10) != 10)
                {
                    throw new InvalidDataException(
                        "Cabecera ID3 incompleta.");
                }

                if (cabecera[0] != 'I' || cabecera[1] != 'D' || cabecera[2] != '3')
                {
                    return posicion;
                }

                for (int i = 6; i <= 9; i++)
                {
                    if ((cabecera[i] & 0x80) != 0)
                    {
                        throw new InvalidDataException(
                            "El tamaño de la etiqueta ID3 es inválido.");
                    }
                }

                long tamanio = ((long)cabecera[6] << 21) | ((long)cabecera[7] << 14) | ((long)cabecera[8] << 7) | cabecera[9];

                bool tieneFooter = cabecera[3] == 4 && (cabecera[5] & 0x10) != 0;

                long siguiente = posicion + 10 + tamanio + (tieneFooter ? 10 : 0);

                if (siguiente > archivo.Length)
                {
                    throw new InvalidDataException(
                        "La etiqueta ID3 excede el tamaño del archivo.");
                }

                archivo.Position = siguiente;
            }

            return archivo.Position;
        }

        /// <summary>
        /// Localiza el final del audio excluyendo
        /// la etiqueta ID3v1, cuando existe.
        /// </summary>
        private static long ObtenerFinAudio(FileStream archivo)
        {
            long fin = archivo.Length;

            if (fin >= 128)
            {
                archivo.Position = fin - 128;

                if (archivo.ReadByte() == 'T' && archivo.ReadByte() == 'A' && archivo.ReadByte() == 'G')
                {
                    fin -= 128;
                }
            }

            return fin;
        }

        /// <summary>
        /// Identifica las cabeceras Xing, Info y VBRI
        /// presentes en el primer frame MPEG.
        /// </summary>
        private static string ObtenerIndicadorBitrate(FileStream archivo, long posicionFrame, int longitudFrame, uint encabezado, int version)
        {
            bool mono = ((encabezado >> 6) & 3) == 3;
            bool tieneCrc = ((encabezado >> 16) & 1) == 0;

            int sideInfo = version == 3 ? (mono ? 17 : 32) : (mono ? 9 : 17);

            int posicionXing = 4 + (tieneCrc ? 2 : 0) + sideInfo;

            string indicador = LeerIdentificador(archivo, posicionFrame, longitudFrame, posicionXing);

            if (indicador == "Xing" || indicador == "Info")
            {
                return indicador;
            }

            indicador = LeerIdentificador(archivo, posicionFrame, longitudFrame, 36);

            return indicador == "VBRI" ? indicador : null;
        }

        /// <summary>
        /// Lee un identificador de cuatro caracteres
        /// sin exceder los límites del frame.
        /// </summary>
        private static string LeerIdentificador(FileStream archivo, long posicionFrame, int longitudFrame,int desplazamiento)
        {
            if (desplazamiento + 4 > longitudFrame)
            {
                return null;
            }

            archivo.Position = posicionFrame + desplazamiento;

            byte[] datos = new byte[4];

            if (archivo.Read(datos, 0, 4) != 4)
            {
                return null;
            }

            return System.Text.Encoding.ASCII.GetString(datos);
        }
    }
}