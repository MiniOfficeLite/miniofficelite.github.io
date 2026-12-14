
const officeImage = (() => {
  "use strict";

  const formats = {
    "image/png": { extension: ".png", label: "PNG image" },
    "image/jpeg": { extension: ".jpg", label: "JPEG image" },
    "image/webp": { extension: ".webp", label: "WebP image" }
  };
  const maxSide = 8192;
  const maxPixels = 16 * 1024 * 1024;
  const pane = byId("image-editor");
  const tab = byId("btn-mode-image");
  const viewport = byId("image-preview-scroll");
  const preview = byId("image-preview");
  const input = byId("image-file-input");
  const settings = byId("image-settings");
  const width = byId("image-width");
  const height = byId("image-height");
  const keepRatio = byId("image-lock-ratio");
  const format = byId("image-format");
  const depth = byId("image-depth");
  const target = byId("image-target");
  const targetUnit = byId("image-target-unit");
  const allowSmaller = byId("image-allow-smaller");
  const openButton = byId("image-open");
  const resizeButton = byId("image-resize");
  const saveButton = byId("image-save");
  const originalButton = byId("image-original");
  const fileOpenButton = byId("file-open-image");
  const fileSaveButton = byId("file-save-image");
  const saveDialog = byId("image-save-dialog");
  const saveName = byId("image-save-name");
  const destination = setupSaveDestination(saveDialog, "image-save", () => "Download");
  const message = byId("image-message");
  let source;
  let result;
  let showingOriginal = false;
  let busy = false;
  let zoom = 100;
  let lastDimension = width;

  function currentFile() {
    return result?.file || source?.file;
  }

  function status(text = "", error = false) {
    message.textContent = text;
    message.hidden = !text;
    message.toggleAttribute("data-error", error);
  }

  function updateControls() {
    for (const group of settings.querySelectorAll("fieldset")) group.disabled = busy || !source;
    depth.hidden = format.value !== "image/png";
    allowSmaller.disabled = !target.value;
    resizeButton.disabled = busy || !source;
    openButton.disabled = fileOpenButton.disabled = busy;
    saveButton.disabled = fileSaveButton.disabled = busy || !result;
    originalButton.hidden = !result;
    originalButton.disabled = busy;
    originalButton.textContent = showingOriginal ? "View Result" : "View Original";
    originalButton.setAttribute("aria-pressed", String(showingOriginal));
    if (!pane.hidden) {
      updatePrintControl();
      refreshOfficeZoom();
    }
  }

  function fileSize(bytes) {
    if (bytes < 1000) return bytes + " B";
    const [divisor, unit] = bytes < 1000000 ? [1000, "KB"] : [1000000, "MB"];
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(bytes / divisor) + " " + unit;
  }

  function imageInfo(image) {
    return image.width + " × " + image.height + " px · " + fileSize(image.file.size);
  }

  function sizePreview() {
    const image = !showingOriginal && result ? result : source;
    if (!image || pane.hidden) return;
    const fit = Math.min(1, Math.max(1, viewport.clientWidth - 26) / image.width,
      Math.max(1, viewport.clientHeight - 26) / image.height);
    const scale = fit * zoom / 100;
    preview.width = Math.max(1, Math.round(image.width * scale));
    preview.height = Math.max(1, Math.round(image.height * scale));
  }

  function showPreview() {
    const image = !showingOriginal && result ? result : source;
    preview.hidden = !image;
    byId("image-empty").hidden = Boolean(image);
    if (image) {
      preview.src = image.url;
      preview.alt = image === result ? "Resized image preview" : "Original image preview";
    } else preview.removeAttribute("src");
    const sourceInfo = byId("image-source-info");
    sourceInfo.hidden = !source;
    if (source) sourceInfo.textContent = "Original " + imageInfo(source);
    const resultInfo = byId("image-result-info");
    resultInfo.hidden = !result;
    if (result) resultInfo.textContent = "Result " + imageInfo(result) +
      (result.depth ? " · " + result.depth + "-bit PNG" : "");
    sizePreview();
    updateControls();
  }

  function clearResult() {
    if (result) URL.revokeObjectURL(result.url);
    result = undefined;
    showingOriginal = false;
    showPreview();
  }

  function setZoom(percent) {
    zoom = percent;
    sizePreview();
    refreshOfficeZoom();
  }

  function openTab() {
    if (!pane.hidden) return;
    commitOpenCell();
    if (sheetSizeDialog.open) closeSheetSize(false);
    if (!editMenu.hidden) closeEditMenu();
    if (document.body.hasAttribute("data-pdf-tab")) leavePdfTab();
    rememberPdfTab(false);
    fileMenu.open = markdownMenu.open = false;
    for (const mode of ["excel", "word"]) {
      byId(mode + "-tools").hidden = byId(mode + "-wrap").hidden = true;
      const otherTab = byId("btn-mode-" + mode);
      otherTab.setAttribute("aria-selected", "false");
      otherTab.tabIndex = -1;
    }
    byId("sheet-formula-tools").hidden = true;
    document.body.setAttribute("data-image-tab", "");
    tab.setAttribute("aria-selected", "true");
    tab.tabIndex = 0;
    pane.hidden = false;
    refreshCurrentFileName();
    showPreview();
  }

  function leave() {
    pane.hidden = true;
    document.body.removeAttribute("data-image-tab");
    tab.setAttribute("aria-selected", "false");
    tab.tabIndex = -1;
  }

  function fitDimensions(originalWidth, originalHeight) {
    const scale = Math.min(1, maxSide / originalWidth, maxSide / originalHeight,
      Math.sqrt(maxPixels / (originalWidth * originalHeight)));
    return [Math.max(1, Math.floor(originalWidth * scale)), Math.max(1, Math.floor(originalHeight * scale))];
  }

  async function openFile(file) {
    if (!file || busy) return;
    busy = true;
    updateControls();
    status("Opening image…");
    let bitmap;
    try {
      if (file.size > imageFileLimit) throw new Error("Choose an image smaller than 20 MB.");
      const type = rasterType(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
      if (!type) throw new Error("Choose a PNG, JPEG, WebP, or GIF image.");
      bitmap = await createImageBitmap(file);
      if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 50 * 1000 * 1000) {
        throw new Error("Choose an image under 50 megapixels.");
      }
      const typedFile = file.type === type ? file : new File([file], file.name, { type });
      const original = { file: typedFile, bitmap, width: bitmap.width, height: bitmap.height,
        url: URL.createObjectURL(typedFile) };
      if (source) {
        source.bitmap.close();
        URL.revokeObjectURL(source.url);
      }
      source = original;
      bitmap = null;
      [width.value, height.value] = fitDimensions(source.width, source.height);
      target.value = "";
      keepRatio.checked = true;
      lastDimension = width;
      allowSmaller.checked = false;
      format.value = type in formats && !format.querySelector('option[value="' + type + '"]').disabled ? type : "image/png";
      depth.value = "32";
      zoom = 100;
      clearResult();
      if (!pane.hidden) refreshCurrentFileName();
      status(type === "image/gif" ? "Resizing a GIF exports one frame." : "");
    } catch (error) {
      bitmap?.close();
      status(error.message || "Could not open this image.", true);
    } finally {
      busy = false;
      updateControls();
    }
  }

  function canvasBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob?.type === type) resolve(blob);
        else reject(new Error("This browser cannot export " + formats[type].label + "."));
      }, type, quality);
    });
  }

  async function fitLossy(canvas, type, limit) {
    const normal = await canvasBlob(canvas, type, 0.92);
    if (!limit || normal.size <= limit) return normal;
    let low = 0.04;
    let high = 0.92;
    let best = await canvasBlob(canvas, type, low);
    if (best.size > limit) return best;
    for (let pass = 0; pass < 7; pass++) {
      const quality = (low + high) / 2;
      const candidate = await canvasBlob(canvas, type, quality);
      if (candidate.size <= limit) {
        best = candidate;
        low = quality;
      } else high = quality;
    }
    return best;
  }

  function pixelColor(data, offset) {
    return data[offset + 3] ? (
      data[offset] * 16777216 + data[offset + 1] * 65536 + data[offset + 2] * 256 + data[offset + 3]
    ) : 0;
  }

  function colorChannels(color) {
    return [color >>> 24, (color >>> 16) & 255, (color >>> 8) & 255, color & 255];
  }

  function paletteBin(data, offset) {
    return ((data[offset] >> 3) << 13) | ((data[offset + 1] >> 3) << 8) |
      ((data[offset + 2] >> 3) << 3) | (data[offset + 3] >> 5);
  }

  function averageColor(bucket) {
    return bucket.sums.map(sum => Math.round(sum / bucket.count));
  }

  function describeColors(colors) {
    const low = [255, 255, 255, 255];
    const high = [0, 0, 0, 0];
    const sums = [0, 0, 0, 0];
    let count = 0;
    for (const color of colors) {
      count += color.count;
      color.channels.forEach((value, index) => {
        low[index] = Math.min(low[index], value);
        high[index] = Math.max(high[index], value);
        sums[index] += value * color.count;
      });
    }
    const range = high.map((max, index) => max - low[index]);
    const span = Math.max(...range);
    return { colors, count, sums, axis: range.indexOf(span), score: span * Math.sqrt(count) };
  }

  function adaptivePalette(data, fallbackColor) {
    const histogram = new Map();
    const step = Math.max(1, Math.floor(data.length / 4 / 32768)) * 4;
    for (let offset = 0; offset < data.length; offset += step) {
      if (!data[offset + 3]) continue;
      const key = paletteBin(data, offset);
      let bucket = histogram.get(key);
      if (!bucket) {
        bucket = { count: 0, sums: [0, 0, 0, 0] };
        histogram.set(key, bucket);
      }
      for (let index = 0; index < 4; index++) bucket.sums[index] += data[offset + index];
      bucket.count++;
    }
    const colors = [...histogram.values()].map(bucket => ({ count: bucket.count, channels: averageColor(bucket) }));
    if (!colors.length) return [[0, 0, 0, 0], colorChannels(fallbackColor)];
    const groups = [describeColors(colors)];
    while (groups.length < 255) {
      let next = -1;
      for (const [index, group] of groups.entries()) {
        if (group.colors.length > 1 && (next < 0 || group.score > groups[next].score)) next = index;
      }
      if (next < 0) break;
      const { colors, axis, count } = groups[next];
      colors.sort((first, second) => first.channels[axis] - second.channels[axis]);
      let split = 0;
      let subtotal = 0;
      do {
        subtotal += colors[split++].count;
      } while (split < colors.length - 1 && subtotal < count / 2);
      groups[next] = describeColors(colors.slice(0, split));
      groups.push(describeColors(colors.slice(split)));
    }
    return [[0, 0, 0, 0], ...groups.map(averageColor)];
  }

  function indexPixels(data) {
    const exact = new Map();
    for (let offset = 0; offset < data.length && exact.size <= 256; offset += 4) {
      const color = pixelColor(data, offset);
      if (!exact.has(color)) exact.set(color, exact.size);
    }
    const indices = new Uint8Array(data.length / 4);
    if (exact.size <= 256) {
      for (let pixel = 0; pixel < indices.length; pixel++) indices[pixel] = exact.get(pixelColor(data, pixel * 4));
      return { indices, palette: [...exact.keys()].map(colorChannels) };
    }
    const palette = adaptivePalette(data, [...exact.keys()].find(color => color !== 0));
    const cache = new Int16Array(262144).fill(-1);
    for (let pixel = 0; pixel < indices.length; pixel++) {
      const offset = pixel * 4;
      if (!data[offset + 3]) continue;
      const key = paletteBin(data, offset);
      if (cache[key] < 0) {
        let nearest = 0;
        let distance = Infinity;
        const [red, green, blue, alpha] = colorChannels(pixelColor(data, offset));
        for (let color = 1; color < palette.length; color++) {
          const [r, g, b, a] = palette[color];
          const match = (red - r) ** 2 + (green - g) ** 2 + (blue - b) ** 2 + (alpha - a) ** 2 * 2;
          if (match < distance) {
            nearest = color;
            distance = match;
          }
        }
        cache[key] = nearest;
      }
      indices[pixel] = cache[key];
    }
    return { indices, palette };
  }

  function pngChunk(type, data) {
    const name = new TextEncoder().encode(type);
    const size = new Uint8Array(4);
    new DataView(size.buffer).setUint32(0, data.length);
    let crc = 0xffffffff;
    for (const segment of [name, data]) {
      for (const byte of segment) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    }
    const checksum = new Uint8Array(4);
    new DataView(checksum.buffer).setUint32(0, crc ^ 0xffffffff);
    return new Blob([size, name, data, checksum]);
  }

  async function encodePng(canvas, depthBits) {
    if (typeof CompressionStream !== "function") throw new Error("This browser cannot encode PNG color depths.");
    const { width, height } = canvas;
    const data = canvas.getContext("2d").getImageData(0, 0, width, height).data;
    const indexed = depthBits === 8 ? indexPixels(data) : null;
    const channels = indexed ? 1 : depthBits / 8;
    const stride = width * channels;
    const scanlines = new Uint8Array((stride + 1) * height);
    for (let y = 0; y < height; y++) {
      const row = y * (stride + 1);
      if (indexed) {
        scanlines.set(indexed.indices.subarray(y * width, (y + 1) * width), row + 1);
        continue;
      }
      // PNG Sub filter stores the difference from the same channel of the preceding pixel.
      scanlines[row] = 1;
      for (let x = 0; x < width; x++) {
        const offset = (y * width + x) * 4;
        for (let channel = 0; channel < channels; channel++) {
          scanlines[row + 1 + x * channels + channel] = data[offset + channel] - (x ? data[offset - 4 + channel] : 0);
        }
      }
    }
    const header = new Uint8Array(13);
    const dimensions = new DataView(header.buffer);
    dimensions.setUint32(0, width);
    dimensions.setUint32(4, height);
    header[8] = 8;
    header[9] = indexed ? 3 : channels === 3 ? 2 : 6;
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", header)];
    if (indexed) {
      parts.push(pngChunk("PLTE", Uint8Array.from(indexed.palette.flatMap(color => color.slice(0, 3)))));
      const alpha = Uint8Array.from(indexed.palette.map(color => color[3]));
      if (alpha.some(value => value !== 255)) parts.push(pngChunk("tRNS", alpha));
    }
    const stream = new Blob([scanlines]).stream().pipeThrough(new CompressionStream("deflate"));
    parts.push(pngChunk("IDAT", new Uint8Array(await new Response(stream).arrayBuffer())));
    parts.push(pngChunk("IEND", new Uint8Array(0)));
    return new Blob(parts, { type: "image/png" });
  }

  async function renderImage(original, request) {
    let { width, height } = request;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: request.type === "image/png" });
    if (!context) throw new Error("Could not start the image renderer.");
    try {
      let blob;
      for (let pass = 0; pass < 9; pass++) {
        canvas.width = width;
        canvas.height = height;
        context.imageSmoothingQuality = "high";
        if (request.type === "image/jpeg" || request.depth === 24) {
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, width, height);
        }
        context.drawImage(original.bitmap, 0, 0, width, height);
        blob = request.type === "image/png" ? await encodePng(canvas, request.depth)
          : await fitLossy(canvas, request.type, request.limit);
        if (!request.limit || blob.size <= request.limit || !request.smaller ||
            (width === 1 && height === 1) || pass === 8) break;
        const factor = Math.max(0.12, Math.min(0.9, Math.sqrt(request.limit / blob.size) * 0.94));
        width = Math.max(1, Math.floor(width * factor));
        height = Math.max(1, Math.floor(height * factor));
      }
      return { blob, width, height };
    } finally {
      canvas.width = canvas.height = 1;
    }
  }

  async function resize() {
    if (!source || busy) return;
    const type = format.value;
    const request = { type, width: width.valueAsNumber, height: height.valueAsNumber,
      depth: type === "image/png" ? Number(depth.value) : null,
      limit: target.value ? Math.floor(target.valueAsNumber * Number(targetUnit.value)) : 0,
      smaller: allowSmaller.checked };
    if (request.width * request.height > maxPixels) {
      status("Choose dimensions with a total of 16 megapixels or less.", true);
      return;
    }
    busy = true;
    resizeButton.textContent = "Resizing…";
    updateControls();
    status("Preparing the preview…");
    try {
      const image = await renderImage(source, request);
      const stem = mailName(source.file.name.replace(/\.[^.]+$/, "")).slice(0, 109);
      const file = new File([image.blob], stem + "-resized" + formats[type].extension, { type });
      const url = URL.createObjectURL(file);
      if (result) URL.revokeObjectURL(result.url);
      result = { file, url, width: image.width, height: image.height, depth: request.depth };
      showingOriginal = false;
      showPreview();
      if (request.limit && file.size > request.limit) {
        status("The result is above " + fileSize(request.limit) + ". Try a smaller resolution or a different format.", true);
      } else if (image.width !== request.width || image.height !== request.height) {
        status("Dimensions reduced to meet the size target.");
      } else status();
    } catch (error) {
      status(error.message || "Could not resize this image.", true);
    } finally {
      busy = false;
      resizeButton.textContent = "Resize Image";
      updateControls();
    }
  }

  function saveAs() {
    if (!result || busy || document.querySelector("dialog[open]")) return;
    fileMenu.open = false;
    saveName.value = result.file.name;
    saveName.setCustomValidity("");
    destination.reset();
    saveDialog.showModal();
    saveName.focus();
    saveName.setSelectionRange(0, saveName.value.lastIndexOf("."));
  }

  byId("image-save-form").addEventListener("submit", async event => {
    event.preventDefault();
    const file = result?.file;
    if (!file) return;
    const { extension, label } = formats[file.type];
    const name = cleanOfficeFilename(saveName.value.replace(/\.(png|jpe?g|webp)$/i, "") + extension, extension);
    if (!name) {
      saveName.setCustomValidity("Enter a valid image file name.");
      saveName.reportValidity();
      return;
    }
    const saved = await destination.save(name, file.type, extension, label, () => file);
    if (saved) {
      saveDialog.close();
      status((saved.downloaded ? "Downloaded " : "Saved ") + saved.name + ".");
    }
  });

  async function print() {
    const file = currentFile();
    if (!file || busy) return;
    fileMenu.open = false;
    const image = result || source;
    const landscape = image.width > image.height;
    try {
      await openOfficePrintFrame(file.name, landscape ? 1031 : 702, (doc, blobUrl) => {
        const css = doc.createElement("style");
        css.textContent = "@page{size:A4 " + (landscape ? "landscape" : "portrait") +
          ";margin:12mm}body{margin:0;text-align:center}img{max-width:100%;max-height:" +
          (landscape ? "184mm" : "270mm") + ";object-fit:contain}";
        const picture = doc.createElement("img");
        picture.src = blobUrl(file);
        picture.alt = "Image to print";
        doc.head.append(css);
        doc.body.append(picture);
      }, () => status("Select a printer in the print dialog."));
    } catch {
      status("Could not prepare the image for printing.", true);
    }
  }

  function pickFile() {
    if (busy) return;
    fileMenu.open = false;
    input.click();
  }

  openButton.onclick = fileOpenButton.onclick = pickFile;
  input.onchange = () => {
    const file = input.files[0];
    input.value = "";
    void openFile(file);
  };
  viewport.addEventListener("dragover", event => {
    if (event.dataTransfer.types.includes("Files")) {
      event.preventDefault();
      viewport.toggleAttribute("data-dragging", !busy);
    }
  });
  viewport.addEventListener("dragleave", event => {
    if (!viewport.contains(event.relatedTarget)) viewport.removeAttribute("data-dragging");
  });
  viewport.addEventListener("drop", event => {
    event.preventDefault();
    viewport.removeAttribute("data-dragging");
    void openFile(event.dataTransfer.files[0]);
  });
  settings.addEventListener("input", event => {
    const field = event.target;
    const changingDimension = field === width || field === height;
    if (changingDimension) lastDimension = field;
    if (field === keepRatio && !keepRatio.checked) return;
    if (source && keepRatio.checked && (changingDimension || field === keepRatio) &&
        lastDimension.validity.valid) {
      const editingWidth = lastDimension === width;
      const ratio = editingWidth ? source.height / source.width : source.width / source.height;
      const otherDimension = editingWidth ? height : width;
      otherDimension.value = Math.max(1, Math.round(lastDimension.valueAsNumber * ratio));
    }
    clearResult();
    status();
  });
  settings.addEventListener("submit", event => {
    event.preventDefault();
    void resize();
  });
  originalButton.onclick = () => {
    showingOriginal = !showingOriginal;
    showPreview();
  };
  saveButton.onclick = fileSaveButton.onclick = saveAs;
  byId("image-save-cancel").onclick = () => saveDialog.close();
  saveName.oninput = () => saveName.setCustomValidity("");
  new ResizeObserver(sizePreview).observe(viewport);

  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  format.querySelector('[value="image/webp"]').disabled = !probe.toDataURL("image/webp").startsWith("data:image/webp");
  tab.disabled = false;
  return { openTab, leave, currentFile, saveAs, print, setZoom,
    fileName: () => source?.file.name || "New Image", percent: () => zoom };
})();
