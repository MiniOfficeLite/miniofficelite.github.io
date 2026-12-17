const officeStorage = (() => {
  const megabyte = 1024 * 1024;
  const limits = [50, 100, 250];
  const toolLabels = { excel: "Spreadsheet", word: "Document", pdf: "PDF", image: "Image" };
  const root = "";
  const lastFolder = {};
  let database;

  function openDatabase() {
    if (database) return database;
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open("office-lite-saved-files", 1);
      request.onupgradeneeded = () => {
        const entries = request.result.createObjectStore("entries", { keyPath: "id" });
        entries.createIndex("tool", "tool");
        request.result.createObjectStore("limits");
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close();
          database = undefined;
        };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => {
      database = undefined;
      throw error;
    });
    return database;
  }

  async function withTool(tool, change) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["entries", "limits"], change ? "readwrite" : "readonly");
      const entries = transaction.objectStore("entries");
      const settings = transaction.objectStore("limits");
      const files = entries.index("tool").getAll(tool);
      const limitRequest = settings.get(tool);
      let result;
      let failure;
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure || transaction.error || new Error("App Storage was interrupted."));
      limitRequest.onsuccess = () => {
        const limit = limitRequest.result ?? 100;
        const records = files.result;
        const used = records.reduce((total, entry) => total + (entry.size ?? 0), 0);
        const snapshot = { records, limit, used };
        try {
          result = change ? change(snapshot, entries, settings) : snapshot;
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
    });
  }

  function validateFolder(records, folder) {
    if (folder !== root && !records.some(entry => entry.folder && entry.id === folder)) {
      throw new Error("This folder no longer exists. Choose another folder.");
    }
  }

  function matchingName(records, parent, name) {
    return records.find(entry => entry.parent === parent && entry.name.toLowerCase() === name.toLowerCase());
  }

  function putFile(tool, parent, name, blob, state, replace) {
    const size = blob.size + (state ? state.bytes.byteLength + new Blob([JSON.stringify(state.notes)]).size : 0);
    return withTool(tool, ({ records, limit, used }, entries) => {
      validateFolder(records, parent);
      const existing = matchingName(records, parent, name);
      if (existing && (existing.folder || !replace)) {
        throw new Error(existing.folder ? "A folder already has that name." : "A file with that name already exists. Rename the file or select Replace existing file.");
      }
      if (used - (existing?.size ?? 0) + size > limit * megabyte) {
        throw new Error("This would exceed the " + limit + " MB App Storage limit. Free up space or raise the limit in Open Saved Files.");
      }
      entries.put({ id: existing?.id ?? crypto.randomUUID(), tool, parent, name, blob, state, size });
    });
  }

  function validName(name) {
    return name && name.length <= 125 && !/[<>:"/\\|?*\u0000-\u001f]|[.]$/.test(name)
      && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
  }

  async function createFolder(tool, parent) {
    const answer = window.prompt("New folder name");
    if (answer === null) return;
    const name = answer.trim();
    if (!validName(name)) throw new Error("Enter a folder name without slashes or reserved characters.");
    const id = crypto.randomUUID();
    await withTool(tool, ({ records }, entries) => {
      validateFolder(records, parent);
      if (matchingName(records, parent, name)) throw new Error("That name is already used in this folder.");
      entries.add({ id, tool, parent, name, folder: true });
    });
    return id;
  }

  function formatSize(bytes) {
    return bytes && bytes < megabyte ? Math.ceil(bytes / 1024) + " KB" : (bytes / megabyte).toLocaleString(undefined, { maximumFractionDigits: 1 }) + " MB";
  }

  function usageText({ used, limit }) {
    return formatSize(used) + " used of " + limit + " MB";
  }

  function storageError(error) {
    if (error?.name === "QuotaExceededError") return "Browser storage is full. Free up space or save to a device folder.";
    if (error instanceof DOMException) return "App Storage is unavailable in this browser. You can save to a device folder.";
    return error?.message || "Could not access App Storage.";
  }

  function populateFolders(select, records, selected) {
    const folders = records.filter(entry => entry.folder);
    const byId = new Map(folders.map(entry => [entry.id, entry]));
    const paths = folders.map(folder => {
      const parts = [];
      for (let parent = folder; parent; parent = byId.get(parent.parent)) parts.unshift(parent.name);
      return new Option(parts.join(" / "), folder.id);
    });
    paths.sort((a, b) => a.label.localeCompare(b.label));
    select.replaceChildren(new Option("App Storage", root), ...paths);
    select.value = byId.has(selected) ? selected : root;
  }

  const dialog = document.getElementById("app-storage-dialog");
  const folderSelect = document.getElementById("app-storage-folder");
  const limitSelect = document.getElementById("app-storage-limit");
  const filesList = document.getElementById("app-storage-files");
  const actions = document.getElementById("app-storage-file-actions");
  const selectedName = document.getElementById("app-storage-selected-name");
  const moveSelect = document.getElementById("app-storage-move-folder");
  const usage = document.getElementById("app-storage-usage");
  const status = document.getElementById("app-storage-status");
  const newFolder = document.getElementById("app-storage-new-folder");
  let managerTool;
  let selectedFile;
  let managerBusy = false;

  function setManagerBusy(busy) {
    managerBusy = busy;
    for (const control of dialog.querySelectorAll("select, button")) control.disabled = busy;
  }

  function fileButton(entry) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = entry.name;
    button.setAttribute("aria-pressed", String(selectedFile?.id === entry.id));
    button.onclick = () => {
      selectedFile = entry;
      for (const row of filesList.querySelectorAll("button")) row.setAttribute("aria-pressed", String(row === button));
      selectedName.textContent = entry.name;
      actions.hidden = false;
    };
    return button;
  }

  async function refreshManager(folder, selection) {
    const { records, limit, used } = await withTool(managerTool);
    populateFolders(folderSelect, records, folder);
    populateFolders(moveSelect, records, folderSelect.value);
    lastFolder[managerTool] = folderSelect.value;
    limitSelect.value = limit;
    usage.textContent = usageText({ used, limit });
    const files = records.filter(entry => !entry.folder && entry.parent === folderSelect.value);
    files.sort((a, b) => a.name.localeCompare(b.name));
    selectedFile = files.find(entry => entry.id === selection);
    actions.hidden = !selectedFile;
    selectedName.textContent = selectedFile?.name || "";
    filesList.replaceChildren();
    for (const entry of files) {
      const item = document.createElement("li");
      const size = document.createElement("span");
      size.textContent = formatSize(entry.blob.size);
      item.append(fileButton(entry), size);
      filesList.append(item);
    }
    document.getElementById("app-storage-empty").hidden = Boolean(files.length);
  }

  async function manage(action) {
    if (managerBusy) return;
    setManagerBusy(true);
    status.textContent = "";
    try {
      await action();
    } catch (error) {
      status.textContent = storageError(error);
    } finally {
      setManagerBusy(false);
    }
  }

  async function openManager(tool) {
    managerTool = tool;
    document.getElementById("app-storage-title").textContent = toolLabels[tool] + " App Storage";
    selectedFile = undefined;
    filesList.replaceChildren();
    actions.hidden = true;
    usage.textContent = "Loading saved files…";
    document.getElementById("app-storage-empty").hidden = true;
    dialog.showModal();
    await manage(async () => {
      try {
        await refreshManager(lastFolder[tool]);
      } catch (error) {
        usage.textContent = "";
        throw error;
      }
    });
  }

  folderSelect.onchange = () => manage(() => refreshManager(folderSelect.value));
  newFolder.onclick = () => manage(async () => {
    const id = await createFolder(managerTool, folderSelect.value);
    if (id) await refreshManager(id);
  });
  limitSelect.onchange = () => manage(async () => {
    const limit = Number(limitSelect.value);
    try {
      await withTool(managerTool, ({ used }, entries, settings) => {
        if (limit * megabyte < used) throw new Error("Free up space before choosing a smaller limit.");
        settings.put(limit, managerTool);
      });
    } finally {
      await refreshManager(folderSelect.value, selectedFile?.id);
    }
  });
  document.getElementById("app-storage-close").onclick = () => dialog.close();
  dialog.addEventListener("cancel", event => {
    if (managerBusy) event.preventDefault();
  });

  document.getElementById("app-storage-open").onclick = () => {
    if (!selectedFile) return;
    const { blob, name, state } = selectedFile;
    dialog.close();
    void openAppStorageFile(new File([blob], name, { type: blob.type }), managerTool, state);
  };
  document.getElementById("app-storage-download").onclick = () => {
    if (selectedFile) downloadFile(selectedFile.name, selectedFile.blob.type, selectedFile.blob);
  };
  document.getElementById("app-storage-delete").onclick = () => manage(async () => {
    const file = selectedFile;
    if (!file || !confirm("Delete “" + file.name + "” from App Storage?")) return;
    await withTool(managerTool, ({ records }, entries) => {
      if (records.some(entry => entry.id === file.id)) entries.delete(file.id);
    });
    await refreshManager(folderSelect.value);
  });

  async function moveFile(name, parent) {
    const id = selectedFile?.id;
    if (!id) return;
    await withTool(managerTool, ({ records }, entries) => {
      const file = records.find(entry => entry.id === id);
      if (!file) throw new Error("This file no longer exists.");
      validateFolder(records, parent);
      const conflict = matchingName(records, parent, name);
      if (conflict && conflict.id !== id) throw new Error("That name is already used in the destination folder.");
      entries.put({ ...file, name, parent });
    });
    await refreshManager(parent, id);
  }

  document.getElementById("app-storage-rename").onclick = () => manage(async () => {
    if (!selectedFile) return;
    const dot = selectedFile.name.lastIndexOf(".");
    const extension = selectedFile.name.slice(dot);
    const answer = window.prompt("Rename file (" + extension + ")", selectedFile.name.slice(0, dot));
    if (answer === null) return;
    const name = answer.trim() + extension;
    if (!answer.trim() || !validName(name)) throw new Error("Enter a valid file name.");
    await moveFile(name, selectedFile.parent);
  });
  document.getElementById("app-storage-move").onclick = () => manage(async () => {
    if (selectedFile) await moveFile(selectedFile.name, moveSelect.value);
  });

  return { createFolder, lastFolder, openManager, populateFolders, putFile, storageError, toolLabels, usageText, withTool };
})();
