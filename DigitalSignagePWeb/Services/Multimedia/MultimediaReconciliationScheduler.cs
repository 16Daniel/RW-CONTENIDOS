using System;
using System.Configuration;
using System.Diagnostics;
using System.Threading;
using System.Web.Hosting;

namespace DigitalSignagePWeb.Services.Multimedia
{
    /// <summary>
    /// Administra la ejecución periódica del reconciliador multimedia
    /// durante el ciclo de vida de la aplicación ASP.NET.
    /// </summary>
    public sealed class MultimediaReconciliationScheduler : IRegisteredObject
    {
        private readonly object _sync = new object();
        private readonly TimeSpan _intervalo;

        private Timer _timer;
        private bool _detenido;
        private bool _ejecutando;
        private bool _registrado;

        /// <summary>
        /// Inicializa el intervalo de reconciliación.
        /// </summary>
        public MultimediaReconciliationScheduler()
        {
            int segundos;

            if (!int.TryParse(
                ConfigurationManager.AppSettings[
                    "Multimedia:ReconciliationIntervalSeconds"],
                out segundos) || segundos <= 0)
            {
                segundos = 60;
            }

            _intervalo = TimeSpan.FromSeconds(segundos);
        }

        /// <summary>
        /// Registra el servicio en ASP.NET e inicia
        /// inmediatamente el primer recorrido.
        /// </summary>
        public void Iniciar()
        {
            lock (_sync)
            {
                if (_detenido || _registrado)
                    return;

                HostingEnvironment.RegisterObject(this);
                _registrado = true;

                try
                {
                    _timer = new Timer(Ejecutar, null, TimeSpan.Zero, Timeout.InfiniteTimeSpan);
                }
                catch
                {
                    _registrado = false;
                    HostingEnvironment.UnregisterObject(this);
                    throw;
                }
            }

            Trace.TraceInformation(
                "Reconciliador multimedia iniciado. Intervalo: {0} segundos.",
                _intervalo.TotalSeconds);
        }

        /// <summary>
        /// Ejecuta un recorrido y programa el siguiente únicamente
        /// después de finalizar el actual.
        /// </summary>
        /// <param name="estado">Estado recibido del temporizador.</param>
        private void Ejecutar(object estado)
        {
            lock (_sync)
            {
                if (_detenido || _ejecutando)
                    return;

                _ejecutando = true;
            }

            try
            {
                var configuration = new MultimediaConfiguration();

                var storageService =
                    new MultimediaStorageService(configuration);

                var reconciliationService = new MultimediaReconciliationService(configuration, storageService);

                reconciliationService.ReconciliarPendientes();
            }
            catch (Exception ex)
            {
                Trace.TraceError(
                    "Error en reconciliación automática multimedia: {0}",
                    ex.ToString());
            }
            finally
            {
                bool desregistrar = false;

                lock (_sync)
                {
                    _ejecutando = false;

                    if (!_detenido)
                    {
                        // Programar el siguiente recorrido.
                        _timer.Change(_intervalo, Timeout.InfiniteTimeSpan);
                    }
                    else if (_registrado)
                    {
                        _registrado = false;
                        desregistrar = true;
                    }
                }

                if (desregistrar)
                    HostingEnvironment.UnregisterObject(this);
            }
        }

        /// <summary>
        /// Detiene futuras ejecuciones y permite finalizar
        /// el recorrido activo durante un cierre controlado.
        /// </summary>
        /// <param name="immediate">
        /// Indica si ASP.NET solicita una detención inmediata.
        /// </param>
        public void Stop(bool immediate)
        {
            bool desregistrar = false;

            lock (_sync)
            {
                _detenido = true;

                _timer?.Dispose();
                _timer = null;

                if (_registrado && (!_ejecutando || immediate))
                {
                    _registrado = false;
                    desregistrar = true;
                }
            }

            if (desregistrar)
                HostingEnvironment.UnregisterObject(this);
        }
    }
}