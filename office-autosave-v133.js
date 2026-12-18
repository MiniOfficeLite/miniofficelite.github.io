const officeAutoSave = (() => {
  const key = "office-lite-autosave";
  const delay = 1200;
  const maxWait = 5000;
  const toggle = document.getElementById("app-autosave");
  const status = document.getElementById("app-autosave-status");
  const jobs = new Map();
  const snapshots = new Map();
  const states = new Map();
  let enabled = true;
  let started = false;
  let revision = 0;
  try {
    enabled = localStorage.getItem(key) !== "off";
  } catch {
    // The setting is still usable for this session.
  }

  function activeSlot() {
    const tool = activeStorageTool();
    return tool === "excel" && openWorkbooks ? "excel-" + openWorkbooks.id() : tool;
  }

  function refresh() {
    if (!started) return;
    const state = states.get(activeSlot());
    toggle.setAttribute("aria-pressed", String(enabled));
    toggle.title = enabled ? "AutoSave is on. Recover the latest draft from File → Open Saved Files."
      : "AutoSave to App Storage is off.";
    const message = !enabled ? "" : state ?? "";
    status.hidden = !message;
    status.textContent = message;
    status.toggleAttribute("data-error", message === "AutoSave failed");
  }

  function schedule(tool, capture, slot = tool) {
    if (!started || !enabled) return;
    let job = jobs.get(slot);
    if (!job) {
      job = { tool, capture: null, since: 0, timer: 0, saving: null };
      jobs.set(slot, job);
    }
    const now = Date.now();
    if (!job.capture) job.since = now;
    job.capture = capture;
    job.updated = revision = Math.max(now, revision + 1);
    states.set(slot, "Saving draft…");
    if (activeSlot() === slot) status.removeAttribute("title");
    refresh();
    clearTimeout(job.timer);
    job.timer = setTimeout(() => void flush(slot), Math.max(0, Math.min(delay, maxWait - (now - job.since))));
  }

  async function flush(slot) {
    const job = jobs.get(slot);
    if (!enabled || !job?.capture || job.saving) return job?.saving;
    const capture = job.capture;
    const updated = job.updated;
    job.capture = null;
    clearTimeout(job.timer);
    job.saving = (async () => {
      await Promise.resolve();
      try {
        const { name, blob, state } = capture();
        await officeStorage.putDraft(job.tool, name, blob, state, updated, slot);
        if (!job.capture) states.set(slot, enabled ? "Draft saved" : "");
      } catch (error) {
        if (!job.capture) states.set(slot, "AutoSave failed");
        if (activeSlot() === slot) status.title = officeStorage.storageError(error);
      } finally {
        job.saving = null;
        refresh();
        if (job.capture && enabled) void flush(slot);
      }
    })();
    return job.saving;
  }

  function captureWorkspace(workspace, baseline = false) {
    if (!started || (!enabled && !baseline)) return;
    const { wordHtml, mode, viewZoom, editorFileNames, ...sheet } = workspace;
    const documentName = editorFileNames.word;
    const sheetName = editorFileNames.excel;
    const documentSignature = JSON.stringify([wordHtml, documentName]);
    const sheetSignature = JSON.stringify({ ...sheet, filename: sheetName || "AutoSave Spreadsheet.json" });
    const previousDocument = snapshots.get("word");
    const slot = "excel-" + (workspace.workbookTabId || openWorkbooks.id());
    const previousSheet = snapshots.get(slot);
    snapshots.set("word", documentSignature);
    snapshots.set(slot, sheetSignature);
    if (baseline) return;

    if (previousSheet !== sheetSignature && (sheetHasContent() || workbookSheets || sheet.pendingCell)) {
      schedule("excel", () => ({
        name: (sheetName || "New Workbook").replace(/\.xlsx$/i, "") + " (AutoSave).json",
        blob: new Blob([JSON.stringify({
          ...JSON.parse(sheetSignature), mode: "excel", wordHtml: "", editorFileNames: { excel: sheetName, word: "" }
        })], { type: "application/json" })
      }), slot);
    }
    if (previousDocument !== documentSignature && documentHasContent()) {
      schedule("word", () => ({
        name: "AutoSave Document.json",
        blob: new Blob([JSON.stringify({
          version: 2, rows: DEFAULT_ROWS, cols: DEFAULT_COLS, mode: "word", wordHtml,
          sheetData: {}, sheetStyles: {}, mergedRanges: {}, filename: "AutoSave Document.json",
          editorFileNames: { excel: "", word: documentName }
        })], { type: "application/json" })
      }));
    }
  }

  function pdf(session) {
    const { bytes, notes, name, page, zoom, scrollTop, scrollLeft } = session;
    schedule("pdf", () => ({
      name,
      blob: new Blob([bytes], { type: "application/pdf" }),
      state: { notes, page, zoom, scrollTop, scrollLeft }
    }));
  }

  function image(file) {
    schedule("image", () => ({ name: file.name, blob: file }));
  }

  function start(workspace) {
    started = true;
    captureWorkspace(workspace, true);
    refresh();
    officeStorage.refreshShortcut();
    new MutationObserver(refresh).observe(document.body, {
      attributes: true, attributeFilter: ["data-pdf-tab", "data-image-tab"]
    });
  }

  toggle.onclick = () => {
    enabled = !enabled;
    try {
      localStorage.setItem(key, enabled ? "on" : "off");
    } catch {
      // Keep the choice active for this session.
    }
    for (const [tool, job] of jobs) {
      clearTimeout(job.timer);
      job.capture = null;
      states.delete(tool);
    }
    if (enabled) captureWorkspace(workspaceData(), true);
    refresh();
  };

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) for (const tool of jobs.keys()) void flush(tool);
  });
  window.addEventListener("pagehide", () => {
    for (const tool of jobs.keys()) void flush(tool);
  });

  return { start, refresh, captureWorkspace, pdf, image };
})();
