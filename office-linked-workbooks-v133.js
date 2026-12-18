const productionLinks = (() => {
  const by = name => document.getElementById("production-" + name);
  const dialog = by("dialog");
  const toolbar = by("summary");
  const prompt = by("message");
  const rowsList = by("reports");
  const folderLabel = by("folder");
  const list = by("available");
  const nameInput = by("file-name");
  const mode = by("date-mode");
  const dateInput = by("report-date");
  const dateSheet = by("date-sheet");
  const dateCell = by("date-cell");
  const automatic = by("automatic");
  const excelPath = by("excel-path");
  const pickInput = by("files");
  const lim = 30;
  const maxFolderFiles = 150;
  const workbookIds = new WeakMap();
  const sheetOwners = new WeakMap();
  let nextWorkbookId = 0;

  function blankConfig() {
    return { id: crypto.randomUUID(), sources: [], externalFiles: [], date: "", dateSheet: "", dateCell: "",
      automatic: true, folder: "", excelPath: "" };
  }

  let config = blankConfig();
  let folderHandle;
  let filesPicked = new Map();
  let states = new Map();
  let choices = [];
  let generation = 0;
  let refreshing = false;
  let lastChecked = null;
  let sessionReady = false;
  const key = value => value.toLowerCase();

  function cleanName(name) {
    return typeof name === "string" && name.length <= 180 &&
      /^[^[\]<>:"/\\|?*\u0000-\u001f]+\.xlsx$/i.test(name) && !name.startsWith("~$") ? name : "";
  }

  function cleanAddress(address) {
    return typeof address === "string" && /^\$?[A-Z]{1,3}\$?[1-9]\d{0,6}$/i.test(address) ? address.replaceAll("$", "").toUpperCase() : "";
  }

  function validDate(year, month, day) {
    if (year < 1900 || year > 9999) return "";
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ?
      date.toISOString().slice(0, 10) : "";
  }

  function reportDate(value, date1904) {
    if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value < 2958466) {
      const serial = Math.floor(value);
      if (!date1904 && serial === 60) return "";
      const base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, serial < 60 ? 31 : 30);
      return new Date(base + serial * 86400000).toISOString().slice(0, 10);
    }
    if (typeof value !== "string") return "";
    const source = value.trim();
    const yearFirst = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:T.*)?$/.exec(source);
    if (yearFirst) return validDate(...yearFirst.slice(1).map(Number));
    const dayFirst = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(source);
    return dayFirst ? validDate(Number(dayFirst[3]), Number(dayFirst[2]), Number(dayFirst[1])) : "";
  }

  function today() {
    const date = new Date();
    return validDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
  }

  function cleanRelativePath(value) {
    if (typeof value !== "string" || value.length > 400) return "";
    const path = value.trim().replaceAll("\\", "/").replace(/\/+$/, "");
    if (/^[\/]|[:*?"<>|\u0000-\u001f]/.test(path)) return "";
    return path;
  }

  function uniqueFiles(values) {
    const names = new Map();
    for (const value of Array.isArray(values) ? values : []) {
      const name = cleanName(value);
      if (name && !names.has(key(name))) names.set(key(name), name);
      if (names.size >= lim) break;
    }
    return [...names.values()];
  }

  function decode(value, externalFiles) {
    const blank = blankConfig();
    if (!value || typeof value !== "object") value = {};
    const links = (externalFiles || value.externalFiles || []);
    const indexed = Array.isArray(links) ? links.slice(0, 250).map(cleanName) : [];
    return {
      id: typeof value.id === "string" && /^[a-f0-9-]{36}$/i.test(value.id) ? value.id : blank.id,
      sources: uniqueFiles(Array.isArray(value.sources) ? value.sources : indexed),
      externalFiles: indexed,
      date: reportDate(value.date) || "",
      dateSheet: typeof value.dateSheet === "string" ? value.dateSheet.trim().slice(0, 31) : "",
      dateCell: cleanAddress(value.dateCell),
      automatic: value.automatic !== false,
      folder: typeof value.folder === "string" ? value.folder.slice(0, 180) : "",
      excelPath: cleanRelativePath(value.excelPath)
    };
  }

  function snapshot() {
    return config.sources.length || config.folder || config.externalFiles.length ? { ...config } : undefined;
  }

  function sessionSnapshot() {
    return { config, folderHandle, filesPicked, states, choices, lastChecked };
  }

  function resume(session) {
    generation++;
    refreshing = false;
    ({ config, folderHandle, filesPicked, states, choices, lastChecked } = session);
    render();
    if (sessionReady && folderHandle) void refresh(false);
    else if (sessionReady && config.folder && !filesPicked.size) void restoreFolder(generation);
  }

  async function useFolderStore(mode, handler) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("office-lite-linked-workbook-folders", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("folders");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction("folders", mode);
        let request;
        try {
          request = handler(transaction.objectStore("folders"));
        } catch (error) {
          transaction.abort();
          reject(error);
          return;
        }
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = () => reject(transaction.error || request.error);
      });
    } finally {
      db.close();
    }
  }

  function statusText(record) {
    if (!record) return "Awaiting refresh";
    if (record.status === "current") return "Current · " + record.date;
    if (record.status === "wrong-date") return "Report date " + record.date;
    if (record.status === "date-missing") return "Report date unavailable";
    if (record.status === "date-unchecked") return "Loaded · date not checked";
    if (record.status === "missing") return "File missing";
    if (record.status === "unreadable") return record.error || "Could not read the workbook";
    return "Reconnect source folder";
  }

  function render() {
    const complete = config.sources.filter(name => states.get(key(name))?.status === "current").length;
    const total = config.sources.length;
    toolbar.hidden = !total || currentMode !== "excel";
    toolbar.textContent = total ? (complete === total ? "Complete" : "Incomplete") +
      " · " + complete + " of " + total + " reports current" : "";
    toolbar.toggleAttribute("data-current", total > 0 && complete === total);
    folderLabel.textContent = folderHandle ? folderHandle.name :
      filesPicked.size ? "Selected files · manual refresh" : config.folder ? config.folder + " · reconnect when needed" : "No folder selected";
    by("refresh").disabled = refreshing || (!folderHandle && !filesPicked.size && !config.folder);
    by("last-checked").textContent = lastChecked ? "Checked " + lastChecked.toLocaleTimeString() : "";
    if (!dialog.open) return;
    by("add").disabled = refreshing;
    by("settings-form").querySelector('button[type="submit"]').disabled = refreshing;
    rowsList.replaceChildren();
    for (const name of config.sources) {
      const entry = states.get(key(name));
      const row = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = name;
      const itemStatus = document.createElement("span");
      itemStatus.textContent = statusText(entry);
      itemStatus.dataset.current = String(entry?.status === "current");
      const unlink = document.createElement("button");
      unlink.type = "button";
      unlink.className = "danger";
      unlink.textContent = "Remove";
      unlink.setAttribute("aria-label", "Remove link to " + name);
      unlink.disabled = refreshing;
      unlink.onclick = () => {
        config.sources = config.sources.filter(source => key(source) !== key(name));
        states.delete(key(name));
        settingsChanged();
      };
      row.append(label, itemStatus, unlink);
      rowsList.append(row);
    }
    by("empty").hidden = Boolean(total);
    list.replaceChildren(...choices.map(name => new Option(name)));
  }

  function recalculate() {
    if (!sessionReady) return;
    refreshGrid();
  }

  function settingsChanged() {
    saveLocal();
    recalculate();
    render();
  }

  async function restoreFolder(token) {
    try {
      const handle = await useFolderStore("readonly", store => store.get(config.id));
      if (token !== generation || !handle) return;
      folderHandle = handle;
      render();
      await refresh(false);
    } catch {
      // Folder selection is available even if the browser declines to remember its handle.
    }
  }

  function restore(value, externalFiles) {
    generation++;
    config = decode(value, externalFiles);
    refreshing = false;
    folderHandle = undefined;
    filesPicked = new Map();
    states = new Map();
    choices = [];
    lastChecked = null;
    render();
    if (sessionReady && config.folder) void restoreFolder(generation);
  }

  function bookId(book) {
    if (!book) return "";
    if (!workbookIds.has(book)) workbookIds.set(book, ++nextWorkbookId);
    return workbookIds.get(book) + "|";
  }

  function owner(sheet) {
    return sheet && sheetOwners.get(sheet);
  }

  function getExternalQualifier(token) {
    const raw = token.startsWith("'") ? token.slice(1, -1).replace(/''/g, "'") : token;
    const match = /^\[([^\]]+)\](.+)$/.exec(raw);
    return match ? { workbook: match[1], sheet: match[2] } : null;
  }

  function sourceName(value) {
    return /^\d+$/.test(value) ? config.externalFiles[Number(value) - 1] || "" : cleanName(value);
  }

  function usable(record) {
    return record && (record.status === "current" || record.status === "date-unchecked");
  }

  function connectedNames() {
    const sources = config.sources.filter(name => usable(states.get(key(name))));
    const open = (openWorkbooks?.sourceNames() || []).filter(name => !config.sources.some(source => key(source) === key(name)));
    return [...sources, ...open];
  }

  function sheetsFor(name) {
    const state = states.get(key(name));
    if (config.sources.some(source => key(source) === key(name))) return usable(state) ? state.sheets : [];
    const sheets = openWorkbooks?.sourceSheets(name) || [];
    for (const sheet of sheets) sheetOwners.set(sheet, sheets);
    return sheets;
  }

  function findSheet(reference, name) {
    return sheetsFor(sourceName(reference)).find(sheet => key(sheet.sheetName) === key(name));
  }

  function prefix(name, sheet) {
    return "'[" + name.replaceAll("'", "''") + "]" + sheet.replaceAll("'", "''") + "'!";
  }

  function dateStatus(sheets, state, expected) {
    if (!config.dateSheet && !config.dateCell) return { ...state, status: "date-unchecked" };
    const source = sheets.find(item => key(item.sheetName) === key(config.dateSheet));
    if (!source || !config.dateCell) return { ...state, status: "date-missing" };
    const value = getCellResult(config.dateCell, new Map(), new Set(), source, sheets);
    const date = reportDate(value, source.details.date1904);
    return { ...state, date, status: !date ? "date-missing" : date === expected ? "current" : "wrong-date" };
  }

  async function readSource(name, force, expected) {
    let file;
    try {
      if (folderHandle) {
        const exactName = choices.find(item => key(item) === key(name)) || name;
        file = await (await folderHandle.getFileHandle(exactName)).getFile();
      } else {
        file = filesPicked.get(key(name));
      }
    } catch (error) {
      return { status: error.name === "NotFoundError" ? "missing" : "permission" };
    }
    if (!file) return { status: "missing" };
    const stamp = file.lastModified + ":" + file.size;
    const previous = states.get(key(name));
    try {
      const sheets = !force && previous?.sheets && previous.stamp === stamp ? previous.sheets : (await readXlsxWorkbook(file)).sheets;
      for (const sheet of sheets) sheetOwners.set(sheet, sheets);
      return dateStatus(sheets, { stamp, sheets }, expected);
    } catch {
      return { status: "unreadable", error: "Workbook unreadable or outside OfficeLite import limits" };
    }
  }

  async function refresh(ask, force = false) {
    if (!sessionReady || refreshing || !config.sources.length || fileActionBusy && !ask) return;
    const token = generation;
    refreshing = true;
    if (ask) prompt.textContent = "Reading factory reports…";
    render();
    try {
      if (folderHandle) {
        let permission = await folderHandle.queryPermission({ mode: "read" });
        if (ask && permission !== "granted") permission = await folderHandle.requestPermission({ mode: "read" });
        if (permission !== "granted") {
          if (token !== generation) return;
          states = new Map(config.sources.map(name => [key(name), { status: "permission" }]));
          prompt.textContent = "Choose the source folder again to allow refresh.";
          recalculate();
          return;
        }
      } else if (!filesPicked.size) {
        if (ask) prompt.textContent = "Choose the factory reports folder first.";
        return;
      }
      const expected = config.date || today();
      const names = [...config.sources];
      const results = [];
      for (const name of names) {
        if (token !== generation) return;
        results.push(await readSource(name, force, expected));
      }
      if (token !== generation) return;
      const changed = names.some((name, i) => {
        const old = states.get(key(name));
        return old?.status !== results[i].status || old.sheets !== results[i].sheets || old.date !== results[i].date;
      });
      states = new Map(names.map((name, i) => [key(name), results[i]]));
      lastChecked = new Date();
      if (ask) prompt.textContent = "Refresh complete.";
      if (changed) recalculate();
    } catch {
      if (token !== generation) return;
      states = new Map();
      prompt.textContent = "Source folder unavailable. Reconnect it and refresh.";
      recalculate();
    } finally {
      if (token === generation) {
        refreshing = false;
        render();
      }
    }
  }

  async function listFolder(handle) {
    const found = [];
    for await (const item of handle.values()) {
      const name = cleanName(item.name);
      if (item.kind === "file" && name && found.length < maxFolderFiles) found.push(name);
    }
    return found.sort((a, b) => a.localeCompare(b));
  }

  function useDetectedFiles() {
    if (!config.sources.length) config.sources = uniqueFiles(choices);
    generation++;
    refreshing = false;
    states = new Map();
    lastChecked = null;
    syncSettings();
    settingsChanged();
    void refresh(false, true);
  }

  function syncSettings() {
    mode.value = config.date ? "specific" : "today";
    dateInput.value = config.date || today();
    dateInput.disabled = !config.date;
    dateSheet.value = config.dateSheet;
    dateCell.value = config.dateCell;
    automatic.checked = config.automatic;
    excelPath.value = config.excelPath;
  }

  by("choose").onclick = async () => {
    if (!window.showDirectoryPicker) {
      prompt.textContent = "This browser needs manual file selection. Choose report files to refresh them.";
      pickInput.click();
      return;
    }
    const token = generation;
    try {
      const handle = await window.showDirectoryPicker({ id: "office-lite-linked-workbooks", mode: "read" });
      const names = await listFolder(handle);
      if (token !== generation) return;
      folderHandle = handle;
      filesPicked = new Map();
      choices = names;
      config.folder = handle.name;
      if (!config.excelPath) config.excelPath = cleanRelativePath("../" + handle.name);
      prompt.textContent = names.length ? "" : "This folder has no .xlsx reports in its main level.";
      useDetectedFiles();
      void useFolderStore("readwrite", store => store.put(handle, config.id)).catch(() => {});
    } catch (error) {
      if (error.name === "AbortError" || token !== generation) return;
      prompt.textContent = "Folder access is unavailable here. Choose report files for manual refresh.";
    }
  };

  pickInput.onchange = () => {
    const files = [...pickInput.files];
    pickInput.value = "";
    if (!files.length) return;
    folderHandle = undefined;
    filesPicked = new Map(files.filter(file => cleanName(file.name)).map(file => [key(file.name), file]));
    choices = [...filesPicked.values()].map(file => file.name);
    prompt.textContent = "File selection is a snapshot. Select the files again after they change.";
    useDetectedFiles();
  };
  by("pick-files").onclick = () => pickInput.click();

  by("add").onclick = () => {
    if (refreshing) return;
    const name = cleanName(nameInput.value.trim());
    if (!name) { prompt.textContent = "Enter a report filename ending in .xlsx."; return; }
    if (config.sources.some(source => key(source) === key(name))) {
      prompt.textContent = "This report is already linked.";
      return;
    }
    if (config.sources.length >= lim) { prompt.textContent = "The limit is " + lim + " linked workbooks."; return; }
    config.sources.push(name);
    nameInput.value = "";
    prompt.textContent = "";
    settingsChanged();
    void refresh(false);
  };

  async function applyControls() {
    if (refreshing) return;
    const selectedDate = mode.value === "specific" ? reportDate(dateInput.value) : "";
    if (mode.value === "specific" && !selectedDate) {
      prompt.textContent = "Choose a valid production date.";
      return;
    }
    const sheet = dateSheet.value.trim();
    const address = cleanAddress(dateCell.value.trim());
    if (Boolean(sheet) !== Boolean(address) || dateCell.value.trim() && !address) {
      prompt.textContent = "Enter both the date worksheet and a valid cell address.";
      return;
    }
    const path = cleanRelativePath(excelPath.value);
    if (excelPath.value.trim() && !path) {
      prompt.textContent = "Enter a relative folder path, such as ../Factory Reports.";
      return;
    }
    const dateChanged = config.date !== selectedDate || config.dateSheet !== sheet || config.dateCell !== address;
    const changed = dateChanged || config.excelPath !== path || config.automatic !== automatic.checked;
    if (changed) {
      config.date = selectedDate;
      config.dateSheet = sheet;
      config.dateCell = address;
      config.excelPath = path;
      config.automatic = automatic.checked;
      if (dateChanged) {
        const expected = selectedDate || today();
        for (const [name, record] of states) {
          if (record.sheets) states.set(name, dateStatus(record.sheets, record, expected));
        }
      }
      settingsChanged();
    }
    prompt.textContent = "Settings applied.";
  }

  by("settings-form").onsubmit = event => { event.preventDefault(); void applyControls(); };
  mode.onchange = () => { dateInput.disabled = mode.value === "today"; };
  by("refresh").onclick = () => void refresh(true, true);
  by("close").onclick = () => dialog.close();

  function open() {
    if (dialog.open) return;
    syncSettings();
    prompt.textContent = "";
    dialog.showModal();
    render();
  }

  function start() {
    sessionReady = true;
    if (config.folder) void restoreFolder(generation);
    setInterval(() => {
      if (!document.hidden && config.automatic && folderHandle) void refresh(false);
    }, 7500);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && config.automatic && folderHandle) void refresh(false);
    });
  }

  return { render, decode, snapshot, sessionSnapshot, resume, restore, bookId, owner, getExternalQualifier, sourceName, findSheet, prefix, connectedNames,
    sheetsFor, open, start, cleanName };
})();


const productionXlsx = (() => {
  const packageRelations = "http://schemas.openxmlformats.org/package/2006/relationships";
  const packageTypes = "http://schemas.openxmlformats.org/package/2006/content-types";
  const metaName = /^_OfficeLiteFactoryPilot(\d+)$/i;
  const linkType = "application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml";
  const qualifier = /"(?:[^"]|"")*"|'\[[^\]]+\](?:[^']|'')+'(?=!)|\[[^\]]+\][A-Za-z_][\w.]*(?=!)/g;

  function metadata(root) {
    const names = xlsxChild(root, "definedNames");
    const chunks = Array.from(names?.children || []).map(node => {
      const id = metaName.exec(node.getAttribute("name") || "");
      return id && [Number(id[1]), node.textContent.replace(/^"|"$/g, "")];
    }).filter(Boolean).sort((a, b) => a[0] - b[0]);
    if (!chunks.length || chunks.length > 100 || chunks.some(([id], index) => id !== index + 1)) return undefined;
    try {
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(chunks.map(entry => entry[1]).join("")), c => c.charCodeAt(0))));
    } catch {
      return undefined;
    }
  }

  function filename(target) {
    if (!target) return "";
    let name = target.split(/[\\/]/).pop();
    try { name = decodeURIComponent(name); } catch {}
    return productionLinks.cleanName(name);
  }

  async function paths(part, root, workbookPath, rels) {
    const references = xlsxChild(root, "externalReferences");
    return Promise.all(Array.from(references?.children || []).map(async node => {
      try {
        const rel = rels.find(item => item.id === officeRelId(node) && item.type === "externalLink");
        if (!rel) return "";
        const path = xlsxPartPath(workbookPath, rel.target);
        const relation = await part(xlsxRelationshipPath(path));
        const external = Array.from(relation.children).find(item => item.getAttribute("Type")?.endsWith("/externalLinkPath"));
        return filename(external?.getAttribute("Target"));
      } catch {
        return "";
      }
    }));
  }

  async function read(part, root, workbookPath, rels) {
    const existing = metadata(root);
    const files = await paths(part, root, workbookPath, rels);
    if (!existing && !files.some(Boolean)) return undefined;
    return productionLinks.decode(existing, files.length ? files : undefined);
  }

  function addChild(parent, namespace, tag, attributes = {}) {
    const node = parent.ownerDocument.createElementNS(namespace, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    parent.append(node);
    return node;
  }

  function ensure(root, tag, following) {
    const found = xlsxChild(root, tag);
    if (found) return found;
    const node = root.ownerDocument.createElementNS(SHEET_NS, tag);
    root.insertBefore(node, Array.from(root.children).find(child => following.has(child.localName)) || null);
    return node;
  }

  function storeMetadata(root, state) {
    const defined = ensure(root, "definedNames", new Set(["calcPr", "oleSize", "customWorkbookViews", "pivotCaches",
      "smartTagPr", "smartTagTypes", "webPublishing", "fileRecoveryPr", "webPublishObjects", "extLst"]));
    for (const name of [...defined.children]) if (metaName.test(name.getAttribute("name") || "")) name.remove();
    const data = xlsxBytesToBase64(new TextEncoder().encode(JSON.stringify(state)));
    (data.match(/.{1,200}/g) || []).forEach((chunk, index) => {
      addChild(defined, SHEET_NS, "definedName", { name: "_OfficeLiteFactoryPilot" + (index + 1), hidden: "1" }).textContent = '"' + chunk + '"';
    });
  }

  function setCache(cell, value) {
    const inline = xlsxChild(cell, "is");
    if (inline) inline.remove();
    const node = xlsxChild(cell, "v") || addChild(cell, SHEET_NS, "v");
    if (value instanceof FormulaError) {
      cell.setAttribute("t", "e");
      node.textContent = { "#CYCLE!": "#REF!", "#ERR": "#VALUE!" }[value.message] || value.message;
    } else if (typeof value === "boolean") {
      cell.setAttribute("t", "b");
      node.textContent = value ? "1" : "0";
    } else if (typeof value === "string") {
      cell.setAttribute("t", "str");
      node.textContent = value;
    } else {
      cell.removeAttribute("t");
      node.textContent = String(value ?? 0);
    }
  }

  async function finalize(blob, models) {
    const config = productionLinks.snapshot() || productionLinks.decode();
    if (!productionLinks.snapshot() && !models.some(model => Object.values(model.sheetData).some(value =>
      value.startsWith("=") && [...value.matchAll(qualifier)].some(match => productionLinks.getExternalQualifier(match[0]))))) return blob;
    const part = openOfficeArchive(await blob.arrayBuffer());
    const root = xlsxRelationships(await part("_rels/.rels")).find(rel => rel.type === "officeDocument");
    if (!root) throw new Error("Workbook relationship missing.");
    const path = xlsxPartPath("", root.target);
    const workbook = await part(path);
    const relationsPath = xlsxRelationshipPath(path);
    const relationshipsXml = await part(relationsPath);
    const relations = xlsxRelationships(relationshipsXml);
    const contentTypesXml = await part("[Content_Types].xml");
    const externalFiles = await paths(part, workbook, path, relations);
    const queued = new Map();
    const names = new Map();
    const edits = new Map([[path, workbook], [relationsPath, relationshipsXml], ["[Content_Types].xml", contentTypesXml]]);
    const rootDir = path.slice(0, path.lastIndexOf("/") + 1);
    const reservedRelIds = new Set(Array.from(relationshipsXml.children, node => node.getAttribute("Id")));
    const serialize = new XMLSerializer();
    const newParts = Object.create(null);

    function indexFor(name, sheet) {
      if (!name) return 0;
      const lower = name.toLowerCase();
      if (!names.has(lower)) names.set(lower, new Set());
      names.get(lower).add(sheet);
      const existing = externalFiles.findIndex(item => item && item.toLowerCase() === lower);
      if (existing >= 0) return existing + 1;
      const number = externalFiles.push(name);
      queued.set(number, name);
      return number;
    }

    const sheetElements = [...(xlsxChild(workbook, "sheets")?.children || [])];
    const cache = new Map();
    for (const model of models) {
      const element = sheetElements.find(node => node.getAttribute("name") === model.sheetName);
      const rel = relations.find(item => item.id === (element && officeRelId(element)) && item.type === "worksheet");
      if (!rel) continue;
      const sheetPath = xlsxPartPath(path, rel.target);
      const sheet = await part(sheetPath);
      let changed = false;
      for (const cell of sheet.getElementsByTagNameNS("*", "c")) {
        const formula = xlsxChild(cell, "f");
        const address = cell.getAttribute("r");
        const value = model.sheetData[address];
        if (!formula || !value?.startsWith("=")) continue;
        const source = formula.textContent || "";
        if (source) {
          const converted = source.replace(qualifier, token => {
            if (token.startsWith('"')) return token;
            const reference = productionLinks.getExternalQualifier(token);
            if (!reference) return token;
            const isIndex = /^\d+$/.test(reference.workbook);
            const oldIndex = isIndex ? Number(reference.workbook) : 0;
            if (oldIndex > 0 && oldIndex <= externalFiles.length && !queued.has(oldIndex)) return token;
            const name = isIndex ? config.externalFiles[oldIndex - 1] : productionLinks.cleanName(reference.workbook);
            const number = indexFor(name, reference.sheet);
            return number ? "'[" + number + "]" + reference.sheet.replaceAll("'", "''") + "'" : token;
          });
          if (converted !== source) formula.textContent = converted;
        }
        const result = getCellResult(address, cache, new Set(), model.sheetName === sheetName ? null : model);
        setCache(cell, result);
        changed = true;
      }
      if (changed) edits.set(sheetPath, sheet);
    }

    if (queued.size) {
      const refs = ensure(workbook, "externalReferences", new Set(["definedNames", "calcPr", "oleSize",
        "customWorkbookViews", "pivotCaches", "smartTagPr", "smartTagTypes", "webPublishing", "fileRecoveryPr", "webPublishObjects", "extLst"]));
      for (const [number, name] of queued) {
        let relId = "rIdOfficeLiteExternal" + number;
        while (reservedRelIds.has(relId)) relId += "_";
        reservedRelIds.add(relId);
        let linkName = "officeLiteExternal" + number + ".xml";
        while (part.entries.has(rootDir + "externalLinks/" + linkName) || newParts[rootDir + "externalLinks/" + linkName]) linkName = "_" + linkName;
        const target = "externalLinks/" + linkName;
        const linkPath = rootDir + target;
        addChild(refs, SHEET_NS, "externalReference").setAttributeNS(REL_NS, "r:id", relId);
        addChild(relationshipsXml, packageRelations, "Relationship", { Id: relId, Type: REL_NS + "/externalLink", Target: target });
        addChild(contentTypesXml, packageTypes, "Override", { PartName: "/" + linkPath, ContentType: linkType });
        const sheetNames = new Set([...productionLinks.sheetsFor(name).map(sheet => sheet.sheetName), ...names.get(name.toLowerCase())]);
        newParts[linkPath] = XML_START + '<externalLink xmlns="' + SHEET_NS + '" xmlns:r="' + REL_NS +
          '"><externalBook r:id="rId1"><sheetNames>' + [...sheetNames].map(sheet => '<sheetName val="' + xml(sheet) + '"/>').join("") +
          "</sheetNames></externalBook></externalLink>";
        const location = [config.excelPath, name].filter(Boolean).join("/").split("/").map(segment => encodeURIComponent(segment)).join("/");
        newParts[xlsxRelationshipPath(linkPath)] = XML_START + '<Relationships xmlns="' + packageRelations +
          '"><Relationship Id="rId1" Type="' + REL_NS + '/externalLinkPath" TargetMode="External" Target="' +
          xml(location) + '"/></Relationships>';
      }
    }
    storeMetadata(workbook, { ...config, externalFiles });
    const calc = xlsxChild(workbook, "calcPr");
    if (calc) calc.setAttribute("fullCalcOnLoad", "1");
    const parts = Object.assign(Object.create(null), newParts);
    let total = 0;
    for (const [entry, info] of part.entries) {
      if (entry.endsWith("/")) continue;
      total += info.size;
      if (total > 48 * 1024 * 1024) throw new Error("The linked workbook is too large to export here.");
      parts[entry] = edits.has(entry) ? XML_START + serialize.serializeToString(edits.get(entry)) : await part(entry, true);
    }
    return zipParts(parts, XLSX_TYPE);
  }

  return { read, finalize };
})();
