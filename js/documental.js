// "Documental": abre img/documental.png (muro narrativo) a pantalla completa, con botón para volver al mapa.
(() => {
  const view = document.getElementById("doc-view");
  const openBtn = document.getElementById("doc-open");
  if (!view || !openBtn) return;
  const back = document.getElementById("doc-back");
  const zoom = document.getElementById("doc-zoom");
  const body = document.getElementById("doc-body");
  let opener = null;

  const setZoom = (on) => {
    view.classList.toggle("zoomed", on);
    zoom.setAttribute("aria-pressed", String(on));
    zoom.textContent = on ? "Ajustar a la pantalla" : "Ampliar";
  };
  function open() {
    opener = document.activeElement;
    setZoom(false);
    view.hidden = false;
    document.body.classList.add("doc-open");
    back.focus();
  }
  function close() {
    view.hidden = true;
    document.body.classList.remove("doc-open");
    if (opener && opener.focus) opener.focus();
  }

  openBtn.addEventListener("click", open);
  back.addEventListener("click", close);
  zoom.addEventListener("click", () => setZoom(!view.classList.contains("zoomed")));
  body.querySelector("img").addEventListener("click", () => setZoom(!view.classList.contains("zoomed")));
  // Escape cierra el documental antes que cualquier otro manejador (menú, infografías)
  window.addEventListener("keydown", (e) => {
    if (view.hidden) return;
    if (e.key === "Escape") { e.stopImmediatePropagation(); e.preventDefault(); close(); }
    else if (e.key === "Tab") { // mantiene el foco dentro del diálogo
      const f = [back, zoom]; const i = f.indexOf(document.activeElement);
      e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
    }
  }, true);
})();
