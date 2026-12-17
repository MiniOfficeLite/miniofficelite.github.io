const officePrint = (() => {
  const pixelsPerMillimetre = 96 / 25.4;
  const pointsPerMillimetre = 72 / 25.4;
  const margin = 12;
  const paperSizes = {
    a3: [297, 420], a4: [210, 297], a5: [148, 210],
    letter: [215.9, 279.4], legal: [215.9, 355.6], tabloid: [279.4, 431.8]
  };
  const get = id => document.getElementById("office-print-" + id);
  const dialog = get("dialog");
  const paper = get("paper");
  const orientation = get("orientation");
  const scale = get("scale");
  const onePage = get("one-page");
  const area = get("area");
  const stage = get("stage");
  const status = get("status");
  const confirm = get("confirm");
  const controls = dialog.querySelectorAll("input, select");
  let job;
  let layout;
  let revision = 0;
  let previewUrl;
  let renderTask;
  let printing = false;

  function options() {
    return {
      size: paperSizes[paper.value],
      label: paper.selectedOptions[0].textContent,
      orientation: orientation.value,
      scale: Math.max(10, Math.min(100, Number(scale.value) || 100)) / 100,
      onePage: onePage.checked
    };
  }

  function orientedSize(size, landscape) {
    const standard = [...size].sort((a, b) => a - b);
    return landscape ? standard.reverse() : standard;
  }

  function landscapeFor(choice, automatic) {
    return choice === "auto" ? automatic : choice === "landscape";
  }

  function pageRule(size, inset) {
    return "{ size: " + size.map(value => value + "mm").join(" ") + "; margin: " + inset + "mm; }";
  }

  function fitScale(width, height, availableWidth, availableHeight, upperLimit) {
    return Math.min(upperLimit, availableWidth / Math.max(1, width), availableHeight / Math.max(1, height));
  }

  function describe(settings, size, factor) {
    const direction = size[0] > size[1] ? "Landscape" : "Portrait";
    const percent = Math.floor(factor * 1000 + 1e-7) / 10;
    return settings.label + " · " + direction + " · " + percent + "% content scale";
  }

  function clearPreview() {
    if (renderTask) renderTask.cancel();
    renderTask = null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
    layout = null;
    stage.replaceChildren();
    stage.hidden = true;
  }

  function fitPreviewToWindow() {
    if (!layout || !stage.firstElementChild) return;
    const factor = Math.min(1, Math.max(1, area.clientWidth - 24) / layout.width);
    stage.style.width = layout.width * factor + "px";
    stage.style.height = layout.height * factor + "px";
    stage.firstElementChild.style.transform = "scale(" + factor + ")";
  }

  async function prepareFlow(doc, snapshot, settings, forcedSize) {
    const style = doc.createElement("style");
    style.textContent = snapshot.styles + [
      "",
      "html { background: #fff; print-color-adjust: exact; -webkit-print-color-adjust: exact; }",
      "body { display: block; height: auto; min-height: 0; overflow: visible; background: #fff; margin: 0; }",
      "@media screen { body { margin: " + margin + "mm; } }",
      "#doc-page { min-height: 0; max-width: none; margin: 0; padding: 0; border: 0; box-shadow: none; }",
      "#doc-page table[data-doc-sized] { max-width: 100%; }",
      "#doc-page img { break-inside: avoid; max-width: 100%; max-height: var(--office-print-image-height); object-fit: contain; }",
      "tr { break-inside: avoid; }",
      "#grid td:not(.fit-cell):not(:has(.cell-rotation, .sheet-picture)) { white-space: pre-wrap; overflow-wrap: anywhere; }",
      "#grid td.wrap-cell .cell-text { max-height: none; }",
      "#grid tr:first-child td { border-top: 1px solid var(--grid); }",
      "#grid tr td:first-child { border-left: 1px solid var(--grid); }"
    ].join("\n");
    doc.head.append(style);
    const content = doc.importNode(snapshot.content, true);
    doc.body.replaceChildren(content);
    const contentWidth = size => (size[0] - margin * 2) * pixelsPerMillimetre;
    const contentHeight = size => (size[1] - margin * 2) * pixelsPerMillimetre;
    const setAvailable = size => {
      if (!snapshot.sheet) content.style.width = contentWidth(size) + "px";
      content.style.setProperty("--office-print-image-height", size[1] - margin * 2 - 1 + "mm");
    };
    const portrait = orientedSize(settings.size, false);
    setAvailable(forcedSize || portrait);
    await Promise.all(Array.from(doc.images, image => image.decode().catch(() => {})));
    await doc.fonts.ready;
    const measure = () => {
      const bounds = content.getBoundingClientRect();
      return { width: Math.max(content.scrollWidth, bounds.width), height: bounds.height };
    };
    const reference = measure();
    const portraitWidth = contentWidth(portrait);
    const wideDocumentObject = !snapshot.sheet && [
      ...content.querySelectorAll("table[data-doc-sized], img[width][height]")
    ].some(element => element.tagName === "TABLE" ? parseFloat(element.style.width) > portraitWidth :
      Number(element.getAttribute("width")) > Math.max(portraitWidth, Number(element.getAttribute("height"))));
    const wide = reference.width > portraitWidth + 1 || wideDocumentObject ||
      snapshot.sheet && reference.width > reference.height && reference.width > portraitWidth * 0.8;
    const score = paperSize => fitScale(reference.width, reference.height, contentWidth(paperSize), contentHeight(paperSize), settings.scale);
    const portraitScale = score(portrait);
    const landscapeScale = score(orientedSize(settings.size, true));
    const automatic = settings.onePage && snapshot.sheet && landscapeScale !== portraitScale ?
      landscapeScale > portraitScale : wide;
    const size = forcedSize || orientedSize(settings.size, landscapeFor(settings.orientation, automatic));
    setAvailable(size);
    const actual = measure();
    const availableWidth = contentWidth(size);
    const availableHeight = contentHeight(size);
    const factor = fitScale(actual.width, actual.height, actual.width > availableWidth + 0.5 ? availableWidth - 1 : Infinity,
      settings.onePage && actual.height > availableHeight - 2 ? availableHeight - 2 : Infinity, settings.scale);
    content.style.zoom = String(factor);
    style.textContent += "\n@page " + pageRule(size, margin);
    return { size, factor, height: Math.max(size[1] * pixelsPerMillimetre, actual.height * factor + 2 * margin * pixelsPerMillimetre) };
  }

  function pdfLayout(page, settings) {
    const source = page.getViewport({ scale: 1 });
    const width = source.width / pointsPerMillimetre;
    const height = source.height / pointsPerMillimetre;
    const size = orientedSize(settings.size || [width, height], landscapeFor(settings.orientation, width > height));
    const inset = settings.size ? margin : 0;
    const factor = fitScale(width, height, size[0] - inset * 2, size[1] - inset * 2, settings.scale);
    return { size, factor, width: width * factor, height: height * factor };
  }

  async function pdfDocument(snapshot) {
    if (!snapshot.documentPromise) {
      snapshot.documentPromise = (async () => {
        const session = snapshot.session;
        if (!snapshot.includeEdits || !session.notes.length) return session.doc;
        const bytes = await buildPdfDownload(session);
        snapshot.editedTask = openOfficePdfTask(await loadPdfEngine(), bytes);
        return snapshot.editedTask.promise;
      })();
    }
    return snapshot.documentPromise;
  }

  async function renderPdfPage(page, doc, highQuality, preview, onTask = () => {}) {
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(preview ? 1 : highQuality ? 2.5 : 1, 2850 / Math.max(size.width, size.height)) });
    const canvas = doc.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    try {
      const task = page.render({ canvas, viewport, intent: preview ? "display" : "print", background: "#fff" });
      onTask(task);
      await task.promise;
      const blob = await new Promise(resolve => canvas.toBlob(resolve));
      if (!blob) throw new Error("Could not prepare this page.");
      return blob;
    } finally {
      canvas.width = canvas.height = 1;
    }
  }

  async function update() {
    if (!job || printing) return;
    const token = ++revision;
    const snapshot = job;
    const settings = options();
    clearPreview();
    confirm.disabled = true;
    status.textContent = "Preparing preview…";
    let prepared;
    try {
      if (snapshot.type === "flow") {
        const frame = document.createElement("iframe");
        frame.title = "Preview of the printed content";
        frame.style.width = settings.size[0] * pixelsPerMillimetre + "px";
        frame.tabIndex = -1;
        const ready = new Promise(resolve => frame.addEventListener("load", resolve, { once: true }));
        frame.srcdoc = "<!doctype html><html lang='en'><head><meta charset='utf-8'></head><body></body></html>";
        stage.append(frame);
        stage.hidden = false;
        await ready;
        if (token !== revision) return;
        prepared = await prepareFlow(frame.contentDocument, snapshot, settings);
        if (token !== revision) return;
        const width = prepared.size[0] * pixelsPerMillimetre;
        frame.style.width = width + "px";
        frame.style.height = prepared.height + "px";
        layout = { width, height: prepared.height, prepared, settings };
      } else {
        const pdf = await pdfDocument(snapshot);
        const number = snapshot.page;
        const page = await pdf.getPage(number);
        if (token !== revision) return;
        prepared = pdfLayout(page, settings);
        const bitmap = await renderPdfPage(page, document, snapshot.session.canPrintHighQuality, true, task => { renderTask = task; });
        if (token !== revision) return;
        renderTask = null;
        const paperView = document.createElement("div");
        paperView.className = "office-print-paper-preview";
        const [width, height] = prepared.size.map(value => value * pixelsPerMillimetre);
        paperView.style.width = width + "px";
        paperView.style.height = height + "px";
        const image = document.createElement("img");
        previewUrl = URL.createObjectURL(bitmap);
        image.src = previewUrl;
        image.alt = "PDF page " + number;
        image.style.width = prepared.width * pixelsPerMillimetre + "px";
        image.style.height = prepared.height * pixelsPerMillimetre + "px";
        paperView.append(image);
        stage.replaceChildren(paperView);
        stage.hidden = false;
        layout = { width, height, prepared, settings };
        get("page-number").textContent = "Page " + number + " of " + pdf.numPages;
        get("previous").disabled = number <= 1;
        get("next").disabled = number >= pdf.numPages;
      }
      fitPreviewToWindow();
      status.textContent = describe(settings, prepared.size, prepared.factor);
      confirm.disabled = false;
    } catch {
      if (token === revision) status.textContent = "Could not prepare this print preview.";
    }
  }

  function open(snapshot) {
    if (dialog.open || printing) return;
    job = snapshot;
    const fixed = snapshot.type === "pdf";
    paper.options[0].hidden = paper.options[0].disabled = !fixed;
    paper.value = fixed ? "original" : "a4";
    orientation.value = "auto";
    scale.value = "100";
    onePage.checked = false;
    get("flow-fit").hidden = get("flow-note").hidden = fixed;
    get("page-controls").hidden = !fixed;
    get("previous").disabled = get("next").disabled = true;
    get("page-number").textContent = "";
    get("title").textContent = snapshot.exportPdf ? "PDF Export Preview" : "Print Preview";
    confirm.textContent = snapshot.exportPdf ? "Save as PDF…" : "Print…";
    dialog.showModal();
    void update();
  }

  async function cleanPdf(snapshot) {
    if (snapshot?.type !== "pdf" || !snapshot.documentPromise) return;
    await snapshot.documentPromise.catch(() => {});
    await snapshot.editedTask?.destroy().catch(() => {});
  }

  async function preparePdfOutput(doc, imageUrl, snapshot, settings) {
    const source = await pdfDocument(snapshot);
    const css = [
      "@page { margin: 0; }",
      "html, body { margin: 0; padding: 0; }",
      "section { display: grid; place-items: center; break-inside: avoid; overflow: hidden; }",
      "section + section { break-before: page; }",
      "img { display: block; object-fit: contain; }"
    ];
    const rules = new Map();
    for (let number = 1; number <= source.numPages; number++) {
      pdfMessage.textContent = "Preparing page " + number + " of " + source.numPages + " for printing…";
      const page = await source.getPage(number);
      const bounds = pdfLayout(page, settings);
      const blob = await renderPdfPage(page, doc, snapshot.session.canPrintHighQuality, false);
      const key = bounds.size.join(" ");
      if (!rules.has(key)) {
        const name = "office-page-" + rules.size;
        rules.set(key, name);
        css.push("@page " + name + " " + pageRule(bounds.size, 0));
      }
      const section = doc.createElement("section");
      section.style.page = rules.get(key);
      section.style.width = bounds.size[0] + "mm";
      section.style.height = "calc(" + bounds.size[1] + "mm - 0.5px)";
      const image = doc.createElement("img");
      image.src = imageUrl(blob);
      image.alt = "PDF page " + number;
      image.style.width = bounds.width + "mm";
      image.style.height = bounds.height + "mm";
      section.append(image);
      doc.body.append(section);
    }
    const style = doc.createElement("style");
    style.textContent = css.join("\n");
    doc.head.append(style);
  }

  function feedback(snapshot, message) {
    if (snapshot.type === "pdf") pdfMessage.textContent = message;
    else setStatus(message);
  }

  confirm.onclick = async () => {
    if (!job || !layout || printing) return;
    if (!scale.reportValidity()) return;
    const snapshot = job;
    const { prepared, settings } = layout;
    printing = true;
    for (const control of controls) control.disabled = true;
    dialog.close();
    try {
      const width = prepared.size[0] * pixelsPerMillimetre;
      const prepare = snapshot.type === "pdf" ?
        (doc, imageUrl) => preparePdfOutput(doc, imageUrl, snapshot, settings) :
        doc => prepareFlow(doc, snapshot, settings, prepared.size);
      await openOfficePrintFrame(snapshot.title, width, prepare, () => {
        feedback(snapshot, snapshot.exportPdf ? "Choose Save as PDF in the browser print dialog."
          : "Choose a printer in the browser print dialog.");
      });
    } catch {
      feedback(snapshot, "Could not prepare this content for printing.");
    } finally {
      await cleanPdf(snapshot);
      printing = false;
      for (const control of controls) control.disabled = false;
    }
  };

  for (const control of controls) control.addEventListener("change", () => {
    if (scale.reportValidity()) void update();
    else confirm.disabled = true;
  });
  get("previous").onclick = () => { job.page--; void update(); };
  get("next").onclick = () => { job.page++; void update(); };
  dialog.addEventListener("close", () => {
    revision++;
    clearPreview();
    const snapshot = job;
    job = null;
    if (!printing) void cleanPdf(snapshot);
  });
  new ResizeObserver(fitPreviewToWindow).observe(area);

  return {
    openFlow: (title, content, sheet, exportPdf) => open({
      type: "flow", title, content, sheet, exportPdf, styles: document.querySelector("head style").textContent
    }),
    openPdf: (session, includeEdits) => open({ type: "pdf", title: session.name, session, includeEdits, page: session.page })
  };
})();
