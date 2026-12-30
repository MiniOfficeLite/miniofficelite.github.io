"use strict";
// Full view: the sheet, document, PDF or image fills the screen for reading; a floating square returns to editing.
(() => {
  const suites = [
    { mode: "excel", surface: "#excel-wrap", bar: "#formula-bar" },
    { mode: "word", surface: "#word-wrap", bar: "#word-tools" },
    { mode: "pdf", surface: "#pdf-dialog", bar: "#pdf-reader > .pdf-toolbar" },
    { mode: "image", surface: "#image-editor", bar: "#image-editor > .image-tools" }
  ];
  const icon = path => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  const full = "[data-full-view]";

  const style = document.createElement("style");
  style.textContent = `
    .full-view-open { display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 5px; white-space: nowrap; font-weight: 600; }
    #full-view-exit { position: fixed; z-index: 1000; left: max(8px, env(safe-area-inset-left)); top: max(8px, env(safe-area-inset-top));
      width: 44px; height: 44px; min-height: 0; padding: 0; display: grid; place-items: center; border: 1px solid #fff; border-radius: 8px;
      background: #136347; color: #fff; opacity: .55; box-shadow: 0 2px 8px #0005; touch-action: none; cursor: pointer; }
    #full-view-exit:hover, #full-view-exit:focus-visible, #full-view-exit:active { opacity: 1; }
    #full-view-exit[hidden] { display: none; }
    ${full} :is(.topbar, .editor-ribbon, #sheet-formula-tools, #open-workbooks-bar, #workbook-bar, .status-bar, .pdf-toolbar,
      .pdf-text-form, #pdf-message, .image-tools, .image-options, #image-info, #sheet-touch-handle) { display: none !important; }
    ${full} [data-full-surface] { position: fixed !important; inset: 0 !important; z-index: 900; width: auto !important; height: auto !important;
      max-width: none !important; max-height: none !important; min-height: 0 !important; margin: 0 !important; border: 0 !important;
      overflow: auto; background: Canvas; }
    ${full} :is(#pdf-dialog, #image-editor)[data-full-surface] { display: flex; flex-direction: column; overflow: hidden; }
    ${full} #pdf-reader { flex: 1; min-height: 0; display: flex; flex-direction: column; }
    ${full} :is(#pdf-scroll, #image-preview-scroll) { flex: 1; min-height: 0; max-height: none !important; overflow: auto; }
    ${full} [data-full-surface], ${full} [data-full-surface] * { touch-action: auto !important; caret-color: transparent; }
  `;
  document.head.append(style);

  const exit = document.createElement("button");
  exit.id = "full-view-exit";
  exit.type = "button";
  exit.hidden = true;
  exit.title = "Back to editing (Esc)";
  exit.setAttribute("aria-label", "Back to editing");
  exit.innerHTML = icon("M4 20h4L19 9l-4-4L4 16zM13 7l4 4");
  document.body.append(exit);

  let active = null;

  function enter(suite, opener) {
    const surface = document.querySelector(suite.surface);
    if (active || !surface) return;
    document.activeElement?.blur();
    const editable = [...surface.querySelectorAll('[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]')]
      .map(node => [node, node.getAttribute("contenteditable")]);
    editable.forEach(([node]) => node.setAttribute("contenteditable", "false"));
    active = { surface, opener, editable };
    surface.setAttribute("data-full-surface", "");
    document.documentElement.setAttribute("data-full-view", suite.mode);
    exit.hidden = false;
    // Not available for pages on iPhone; the layout above still fills the window there.
    document.documentElement.requestFullscreen?.().catch(() => {});
    dispatchEvent(new Event("resize"));
  }

  function leave() {
    if (!active) return;
    const { surface, opener, editable } = active;
    active = null;
    editable.forEach(([node, value]) => node.setAttribute("contenteditable", value));
    surface.removeAttribute("data-full-surface");
    document.documentElement.removeAttribute("data-full-view");
    exit.hidden = true;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    dispatchEvent(new Event("resize"));
    opener.focus({ preventScroll: true });
  }

  // Some toolbars (the image editor's) are only built when that editor is first opened.
  function addButtons() {
    for (const suite of suites) {
      if (suite.added) continue;
      const bar = document.querySelector(suite.bar);
      if (!bar) continue;
      suite.added = true;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "full-view-open";
      button.title = "Show only the content, full screen";
      button.innerHTML = icon("M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5") + "<span>Full view</span>";
      button.addEventListener("click", () => enter(suite, button));
      bar.prepend(button);
    }
    if (suites.every(suite => suite.added)) watcher.disconnect();
  }
  const watcher = new MutationObserver(addButtons);
  watcher.observe(document.body, { childList: true, subtree: true });
  addButtons();

  // Look only: keep editing handlers from seeing input. Scrolling and zooming stay native.
  for (const type of ["pointerdown", "mousedown", "mouseup", "click", "dblclick", "touchstart", "contextmenu",
    "dragstart", "drop", "beforeinput", "paste", "cut"]) {
    addEventListener(type, event => {
      if (!active || !active.surface.contains(event.target)) return;
      event.stopPropagation();
      if (["contextmenu", "dragstart", "drop", "beforeinput", "paste", "cut", "dblclick"].includes(type)) event.preventDefault();
      const link = type === "click" && event.target.closest("a[href]");
      if (link) {
        event.preventDefault();
        if (/^(https?|mailto):/i.test(link.href)) open(link.href, "_blank", "noopener,noreferrer");
      }
    }, { capture: true, passive: false });
  }
  addEventListener("keydown", event => {
    if (!active || event.target === exit) return;
    event.stopPropagation();
    if (event.key === "Escape") { event.preventDefault(); leave(); }
    else if (["Delete", "Backspace", "Enter", "F2"].includes(event.key)) event.preventDefault();
  }, true);
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) leave(); });

  // The square can be dragged out of the way; a tap or click returns to editing.
  let drag = null, dragged = false;
  exit.addEventListener("pointerdown", event => {
    drag = { x: event.clientX, y: event.clientY, left: exit.offsetLeft, top: exit.offsetTop };
    dragged = false;
    exit.setPointerCapture(event.pointerId);
  });
  exit.addEventListener("pointermove", event => {
    if (!drag) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!dragged && Math.hypot(dx, dy) < 8) return;
    dragged = true;
    exit.style.left = Math.min(Math.max(0, drag.left + dx), innerWidth - exit.offsetWidth) + "px";
    exit.style.top = Math.min(Math.max(0, drag.top + dy), innerHeight - exit.offsetHeight) + "px";
  });
  for (const type of ["pointerup", "pointercancel"]) exit.addEventListener(type, () => { drag = null; });
  exit.addEventListener("click", () => { if (dragged) dragged = false; else leave(); });
  addEventListener("resize", () => { exit.style.left = exit.style.top = ""; });
})();
