using DigitalSignagePWeb.Models;
using Newtonsoft.Json;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Administra la consulta de configuraciones técnicas multimedia
    /// habilitadas y vigentes desde SQL Server.
    /// </summary>
    public sealed class MultimediaTechnicalConfigurationService
    {
        private readonly AccesoDatos _accesoDatos;

        /// <summary>
        /// Inicializa el servicio de configuraciones técnicas.
        /// </summary>
        public MultimediaTechnicalConfigurationService()
        {
            _accesoDatos = new AccesoDatos();
        }

        /// <summary>
        /// Obtiene las configuraciones técnicas multimedia vigentes.
        /// </summary>
        /// <param name="idTipoArchivo">
        /// Identificador del tipo de archivo.
        /// NULL devuelve todas las configuraciones vigentes.
        /// </param>
        /// <returns>Lista de configuraciones técnicas multimedia.</returns>
        /// <exception cref="InvalidOperationException">
        /// No fue posible consultar las configuraciones.
        /// </exception>
        /// <exception cref="InvalidDataException">
        /// La información recuperada es inválida o incompleta.
        /// </exception>
        public List<MultimediaTechnicalConfiguration> ObtenerConfiguraciones(int? idTipoArchivo = null)
        {
            if (idTipoArchivo.HasValue && idTipoArchivo.Value <= 0)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(idTipoArchivo),
                    "El identificador del tipo de archivo debe ser mayor que cero.");
            }

            var parametros = new Dictionary<string, string>
            {
                {
                    "id_tipo_archivo", idTipoArchivo.HasValue ? idTipoArchivo.Value.ToString() : null
                }
            };

            // Consultar las configuraciones desde SQL Server.
            string resultado = _accesoDatos.ExecuteProcedure(_accesoDatos.GCBibliotecaObtenerConfiguracionesMultimedia, parametros);

            if (string.IsNullOrWhiteSpace(resultado))
            {
                throw new InvalidOperationException(
                    "SQL Server no devolvió información de configuraciones multimedia.");
            }

            // Conservar el mensaje original devuelto por SQL Server.
            if (resultado.StartsWith("Error:", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException(resultado);
            }

            // Convertir el resultado al modelo técnico.
            List<MultimediaTechnicalConfiguration> configuraciones;

            try
            {
                configuraciones = JsonConvert.DeserializeObject<List<MultimediaTechnicalConfiguration>>(resultado);
            }
            catch (JsonException ex)
            {
                throw new InvalidDataException(
                    "No fue posible interpretar las configuraciones multimedia: "
                    + ex.Message,
                    ex);
            }

            if (configuraciones == null || configuraciones.Count == 0)
            {
                throw new InvalidDataException(
                    "No existen configuraciones multimedia vigentes.");
            }

            // Verificar la integridad de las configuraciones recuperadas.
            foreach (var configuracion in configuraciones)
            {
                ValidarConfiguracion(configuracion);
            }

            // No debe existir más de una configuración vigente por tipo.
            if (configuraciones
                .GroupBy(x => x.IdTipoArchivo)
                .Any(x => x.Count() > 1))
            {
                throw new InvalidDataException(
                    "Existen configuraciones multimedia vigentes duplicadas.");
            }

            if (idTipoArchivo.HasValue &&
                (configuraciones.Count != 1 ||
                 configuraciones[0].IdTipoArchivo != idTipoArchivo.Value))
            {
                throw new InvalidDataException(
                    "La configuración recuperada no corresponde al tipo solicitado.");
            }

            return configuraciones;
        }

        /// <summary>
        /// Obtiene la configuración técnica vigente de un tipo de archivo.
        /// </summary>
        /// <param name="idTipoArchivo">
        /// Identificador del tipo de archivo.
        /// </param>
        /// <returns>Configuración técnica correspondiente.</returns>
        public MultimediaTechnicalConfiguration ObtenerConfiguracion(int idTipoArchivo)
        {
            return ObtenerConfiguraciones(idTipoArchivo).Single();
        }

        /// <summary>
        /// Verifica los datos esenciales de una configuración técnica.
        /// </summary>
        /// <param name="configuracion">
        /// Configuración recuperada desde SQL Server.
        /// </param>
        /// <exception cref="InvalidDataException">
        /// La configuración no cumple las condiciones básicas de integridad.
        /// </exception>
        private static void ValidarConfiguracion(MultimediaTechnicalConfiguration configuracion)
        {
            if (configuracion == null)
            {
                throw new InvalidDataException(
                    "Se recuperó una configuración multimedia nula.");
            }

            if (configuracion.IdConfiguracionMultimedia <= 0 || configuracion.IdTipoArchivo <= 0 || string.IsNullOrWhiteSpace(configuracion.VersionEstandar))
            {
                throw new InvalidDataException(
                    "La configuración multimedia contiene datos de identificación inválidos.");
            }

            if (!configuracion.Habilitado || !configuracion.Vigente)
            {
                throw new InvalidDataException(
                    $"La configuración {configuracion.IdConfiguracionMultimedia} " +
                    "no está habilitada o vigente.");
            }

            if (string.IsNullOrWhiteSpace(configuracion.FormatosPermitidos))
            {
                throw new InvalidDataException(
                    $"La configuración {configuracion.IdConfiguracionMultimedia} " +
                    "no tiene formatos permitidos definidos.");
            }
        }
    }
}