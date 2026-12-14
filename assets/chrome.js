/* Page chrome: registers the service worker (so the site installs like an app
   and can show notifications) and shows a "تثبيت التطبيق" banner on mobile
   once the browser says the app can be installed. Runs on every page before
   the app module. */
(function () {
  var DISMISS_KEY = "cvInstallBannerDismissed";
  var INSTALLED_KEY = "cvAppInstalled";

  /* ---------- service worker ---------- */
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function (err) {
        console.warn("service worker registration failed:", err && err.message);
      });
    });
  }

  /* ---------- install banner ---------- */
  var deferredPrompt = null;
  var banner = null;

  function safeGet(store, key) {
    try { return window[store].getItem(key); } catch (e) { return null; }
  }
  function safeSet(store, key, value) {
    try { window[store].setItem(key, value); } catch (e) {}
  }

  function isStandalone() {
    try {
      return window.matchMedia("(display-mode: standalone)").matches ||
             window.matchMedia("(display-mode: fullscreen)").matches ||
             window.matchMedia("(display-mode: minimal-ui)").matches ||
             navigator.standalone === true;
    } catch (e) { return false; }
  }

  function isMobile() {
    try {
      return window.matchMedia("(pointer: coarse)").matches ||
             window.matchMedia("(max-width: 820px)").matches;
    } catch (e) { return window.innerWidth <= 820; }
  }

  function addStyles() {
    if (document.getElementById("cvInstallStyles")) return;
    var style = document.createElement("style");
    style.id = "cvInstallStyles";
    style.textContent = [
      "#cvInstallBanner{position:fixed;left:10px;right:10px;bottom:86px;z-index:65;",
      "display:flex;align-items:center;gap:10px;direction:rtl;text-align:right;",
      "background:#0d1626;border:1px solid #d9ad55;border-radius:14px;padding:10px 12px;",
      "box-shadow:0 10px 26px rgba(0,0,0,.55);font-family:Arial,Tahoma,sans-serif;}",
      "#cvInstallBanner img{width:34px;height:34px;border-radius:8px;flex:0 0 auto;object-fit:contain;}",
      "#cvInstallBanner .cv-ib-text{display:flex;flex-direction:column;flex:1 1 auto;min-width:0;line-height:1.35;}",
      "#cvInstallBanner .cv-ib-text strong{color:#fff;font-size:14px;}",
      "#cvInstallBanner .cv-ib-text span{color:#aab4c4;font-size:12px;}",
      "#cvInstallBanner #cvInstallGo{flex:0 0 auto;background:#d9ad55;color:#111;border:0;",
      "border-radius:10px;padding:9px 16px;font-size:14px;font-weight:bold;font-family:inherit;}",
      "#cvInstallBanner #cvInstallGo:active{background:#c49942;}",
      "#cvInstallBanner #cvInstallClose{flex:0 0 auto;background:transparent;border:0;color:#8ea0b8;",
      "font-size:17px;line-height:1;padding:6px 4px;font-family:inherit;}",
      "@media (min-width:821px){#cvInstallBanner{display:none;}}"
    ].join("");
    document.head.appendChild(style);
  }

  function hideSidebarInstallBtn() {
    var sideBtn = document.getElementById("installAppBtn");
    if (sideBtn) sideBtn.style.display = "none";
  }

  function showSidebarInstallBtn() {
    var sideBtn = document.getElementById("installAppBtn");
    if (sideBtn) sideBtn.style.display = "block";
  }

  function hideBanner() {
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
    banner = null;
    document.body.style.removeProperty("padding-bottom");
  }

  function showBanner() {
    if (banner || document.getElementById("cvInstallBanner")) return;
    addStyles();
    var wrap = document.createElement("div");
    wrap.id = "cvInstallBanner";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-label", "تثبيت التطبيق");

    var icon = document.createElement("img");
    icon.src = "/icons/icon-192.png";
    icon.alt = "";
    icon.width = 34;
    icon.height = 34;

    var text = document.createElement("div");
    text.className = "cv-ib-text";
    var title = document.createElement("strong");
    title.textContent = "ثبّت CodeVerse على موبايلك";
    var sub = document.createElement("span");
    sub.textContent = "يفتح زي أي تطبيق، من غير شريط المتصفح";
    text.appendChild(title);
    text.appendChild(sub);

    var go = document.createElement("button");
    go.id = "cvInstallGo";
    go.type = "button";
    go.textContent = "تثبيت";

    var close = document.createElement("button");
    close.id = "cvInstallClose";
    close.type = "button";
    close.setAttribute("aria-label", "إغلاق");
    close.textContent = "✕";

    go.addEventListener("click", function () {
      if (!deferredPrompt) { hideBanner(); return; }
      var ev = deferredPrompt;
      deferredPrompt = null;
      try {
        ev.prompt();
        if (ev.userChoice && typeof ev.userChoice.then === "function") {
          ev.userChoice.then(function (choice) {
            if (choice && choice.outcome === "accepted") hideBanner();
          }).catch(function () {});
        }
        hideBanner();
      } catch (err) {
        console.warn("install prompt failed:", err && err.message);
        hideBanner();
      }
    });

    close.addEventListener("click", function () {
      safeSet("sessionStorage", DISMISS_KEY, "1");
      hideBanner();
      if (deferredPrompt) showSidebarInstallBtn();
    });

    wrap.appendChild(icon);
    wrap.appendChild(text);
    wrap.appendChild(go);
    wrap.appendChild(close);
    document.body.appendChild(wrap);
    banner = wrap;
    /* app.js also reveals the sidebar install button when the prompt fires;
       hide it on the next tick so there is only one install entry point. */
    hideSidebarInstallBtn();
    setTimeout(hideSidebarInstallBtn, 0);
    /* push the page content up so the bar never covers text or taps */
    var barHeight = Math.round(wrap.getBoundingClientRect().height) || 73;
    document.body.style.setProperty("padding-bottom", (78 + barHeight + 8) + "px", "important");
  }

  function onInstallPrompt(event) {
    event.preventDefault();
    deferredPrompt = event;
    if (safeGet("localStorage", INSTALLED_KEY) === "1") return;
    if (isStandalone() || !isMobile()) return;
    if (safeGet("sessionStorage", DISMISS_KEY) === "1") return;
    showBanner();
  }

  window.addEventListener("beforeinstallprompt", onInstallPrompt);
  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    safeSet("localStorage", INSTALLED_KEY, "1");
    hideBanner();
    hideSidebarInstallBtn();
  });

  if (isStandalone()) safeSet("localStorage", INSTALLED_KEY, "1");
})();
