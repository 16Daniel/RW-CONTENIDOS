using System;
using System.Web;
using System.Web.Mvc;
using System.Web.Optimization;
using System.Web.Routing;
using System.Web.Security;
using System.Security.Principal;
using DigitalSignagePWeb.Services.Multimedia;

namespace DigitalSignagePWeb
{
    public class MvcApplication : HttpApplication
    {
        private static MultimediaReconciliationScheduler _reconciliationScheduler;

        /// <summary>
        /// Inicializa la aplicación y los servicios en segundo plano.
        /// </summary>
        protected void Application_Start()
        {
            AreaRegistration.RegisterAllAreas();
            FilterConfig.RegisterGlobalFilters(GlobalFilters.Filters);
            RouteConfig.RegisterRoutes(RouteTable.Routes);
            BundleConfig.RegisterBundles(BundleTable.Bundles);

            // Iniciar la reconciliación automática multimedia (para deteccion de errores en cargas por alguna falla del servidor).
            _reconciliationScheduler = new MultimediaReconciliationScheduler();
            _reconciliationScheduler.Iniciar();
        }

        /// <summary>
        /// Detiene los servicios al finalizar la aplicación.
        /// </summary>
        protected void Application_End()
        {
            _reconciliationScheduler?.Stop(false);
        }

        /// <summary>
        /// Reconstruye el usuario autenticado y sus roles
        /// a partir de la cookie de FormsAuthentication.
        /// </summary>
        protected void Application_PostAuthenticateRequest()
        {
            var cookie = Request.Cookies[FormsAuthentication.FormsCookieName];

            if (cookie == null) return;

            try
            {
                var ticket = FormsAuthentication.Decrypt(cookie.Value);

                if (ticket == null || ticket.Expired) return;

                var identity = new GenericIdentity(ticket.Name);

                var roles = ticket.UserData
                    .Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries);

                Context.User = new GenericPrincipal(identity, roles);
            }
            catch
            {
                // Cookie inválida: el usuario queda como anónimo.
            }
        }
    }
}