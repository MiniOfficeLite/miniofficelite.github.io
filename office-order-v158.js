"use strict";
// Everyday tools sit first (top-left) in every toolbar; the rest keep their original order after them.
(() => {
  // "#id" = that control (or the group holding it); any other entry = a direct button with that label.
  const bars = {
    "#excel-tools": ["#btn-sheet-undo", "#btn-sheet-redo", "#btn-sheet-copy", "#btn-sheet-paste", "#btn-sheet-cut",
      "#btn-bold", "#btn-italic", "#btn-underline", "#cell-font-size", "#btn-font-smaller", "#btn-font-larger",
      "#align-select", "#btn-fill", "#font-palette-button", "#font-color-palette", "#border-select", "#btn-merge",
      "#merge-select", "#btn-autosum", "#cell-number-format", "#btn-wrap", "#btn-add-row", "#btn-add-col",
      "#btn-del-row", "#btn-del-col"],
    "#word-tools": ["Undo", "Redo", "Copy", "Paste", "Cut", "B", "I", "U", "#doc-font-size", "#doc-font-smaller",
      "#doc-font-larger", "#doc-align-select", "#doc-heading-select", "Bullets", "Numbering", "#doc-highlight-button",
      "#doc-font-palette-button", "#doc-font-palette", "#doc-table-tools"],
    "#pdf-reader > .pdf-toolbar": ["#pdf-title", "#pdf-open", "#pdf-save", "#pdf-download", "#pdf-toggle-edit",
      "#pdf-previous", "#pdf-page-number", "#pdf-next", "#pdf-zoom"],
    "#image-editor > .image-tools": ["#image-open", "#image-camera-open", "#image-crop", "#image-resize",
      "#image-drawing-undo", "#image-drawing-redo", "#image-save", "#image-to-pdf", "#image-print-preview"],
    ".topbar .file-shortcuts": ["Save", "#quick-open", "#quick-new"]
  };
  const done = new Set();

  function arrange() {
    for (const [selector, wanted] of Object.entries(bars)) {
      const bar = !done.has(selector) && document.querySelector(selector);
      if (!bar) continue;
      const items = [...bar.children];
      const first = wanted.map(want => items.find(item => want[0] === "#"
        ? item.matches(want) || item.querySelector(":scope > " + want)
        : item.tagName === "BUTTON" && item.textContent.trim() === want));
      if (!first.some(Boolean)) continue;       // toolbar not filled yet
      done.add(selector);
      const pinned = items.filter(item => item.matches(".full-view-open"));
      bar.prepend(...pinned, ...new Set(first.filter(Boolean)));
    }
    if (done.size === Object.keys(bars).length) observer.disconnect();
  }
  const observer = new MutationObserver(arrange);
  observer.observe(document.body, { subtree: true, childList: true });
  arrange();
})();
