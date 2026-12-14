(function () {
  if (typeof window === "undefined" || window.__JAIN_RAGBOT_WIDGET__) return;
  window.__JAIN_RAGBOT_WIDGET__ = true;

  var scriptEl = document.currentScript;
  var origin = "https://ragbot-wheat.vercel.app";
  try {
    if (scriptEl && scriptEl.src) {
      origin = new URL(scriptEl.src).origin;
    }
  } catch (_) {}

  var embedUrl = origin + "/embed";
  var isOpen = false;

  var container = document.createElement("div");
  container.id = "jain-ragbot-widget-root";
  container.style.cssText =
    "position:fixed;bottom:20px;right:20px;z-index:2147483000;font-family:system-ui,-apple-system,sans-serif;";

  var panel = document.createElement("div");
  panel.style.cssText =
    "display:none;width:min(400px,calc(100vw - 32px));height:min(620px,calc(100vh - 100px));margin-bottom:12px;border-radius:18px;overflow:hidden;border:1px solid rgba(255,255,255,0.14);box-shadow:0 20px 50px rgba(0,0,0,0.45);background:#212121;";

  var iframe = document.createElement("iframe");
  iframe.title = "JAIN University FET Campus AI";
  iframe.allow = "microphone";
  iframe.style.cssText = "width:100%;height:100%;border:0;display:block;background:#212121;";
  panel.appendChild(iframe);

  var button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", "Open JAIN FET Campus AI Assistant");
  button.textContent = "Ask JAIN FET AI";
  button.style.cssText =
    "display:inline-flex;align-items:center;gap:8px;padding:12px 18px;border-radius:9999px;border:1px solid rgba(255,255,255,0.18);background:#171717;color:#ffffff;font-size:13px;font-weight:600;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,0.35);";

  button.addEventListener("click", function () {
    isOpen = !isOpen;
    if (isOpen && !iframe.src) {
      iframe.src = embedUrl;
    }
    panel.style.display = isOpen ? "block" : "none";
    button.textContent = isOpen ? "Close Campus AI" : "Ask JAIN FET AI";
  });

  container.appendChild(panel);
  container.appendChild(button);
  document.body.appendChild(container);
})();
