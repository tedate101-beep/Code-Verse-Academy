/* Page chrome: registers the service worker so the site installs like an app
   and can show notifications. Runs on every page before the app module. */
(function () {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function (err) {
      console.warn("service worker registration failed:", err && err.message);
    });
  });
})();
