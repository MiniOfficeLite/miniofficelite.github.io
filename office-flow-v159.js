"use strict";
// One continuous run of tools: no half-empty rows between the top bar, the editing tools and the sheet bars.
(() => {
  const topbar = document.querySelector(".topbar");
  // Wide screens only. On phones and short screens the editing tools keep their own scrolling strip.
  const wide = matchMedia("(min-width: 900px) and (min-height: 600px)");
  const ribbons = ["excel-tools", "word-tools"].map(id => {
    const bar = document.getElementById(id);
    const home = document.createComment(id);
    bar.before(home);
    return { bar, home };
  });
  const name = document.getElementById("current-file-name");
  const status = document.querySelector(".status-bar");
  function place() {
    // On wide screens the file name sits in the status bar, so it never needs a toolbar row of its own.
    if (wide.matches) status.prepend(name);
    else topbar.prepend(name);
    for (const { bar, home } of ribbons) {
      if (wide.matches) topbar.append(bar);
      else home.after(bar);
    }
  }
  wide.addEventListener("change", place);
  place();

  // Workbook tabs and worksheet tabs share their rows.
  const sheets = document.createElement("div");
  sheets.id = "sheet-bars";
  const first = document.getElementById("open-workbooks-bar");
  first.before(sheets);
  sheets.append(first, document.getElementById("workbook-bar"));
})();
