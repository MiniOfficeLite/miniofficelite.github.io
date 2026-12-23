
const officeImage = (() => {
  "use strict";

  const formats = {
    "image/png": { extension: ".png", label: "PNG image" },
    "image/jpeg": { extension: ".jpg", label: "JPEG image" },
    "image/webp": { extension: ".webp", label: "WebP image" }
  };
  const pixelsPerInch = 300;
  const mmPerInch = 25.4;
  const photoSizes = new Map([
    ["india-print", { mm: [35, 45], guide: "https://services1.passportindia.gov.in/psp/Apply" }],
    ["india-upload", { pixels: [630, 810], jpegOnly: true,
      note: "630 × 810 px JPEG. Check your mission’s file and photo requirements.", guide: "https://eoinouakchott.gov.in/pdf/ICAO%20Photo%20guidlines%20w.e.f.%2001.09.2025.pdf" }],
    ["us", { mm: [50.8, 50.8], guide: "https://travel.state.gov/en/passports/apply/help/photos.html" }],
    ["uk", { mm: [35, 45], guide: "https://www.gov.uk/photos-for-passports/photo-requirements" }],
    ["canada", { mm: [50, 70], guide: "https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html",
      note: "For paper applications, Canada requires a commercial photographer." }],
    ["australia", { mm: [35, 45], guide: "https://www.passports.gov.au/help/passport-photos" }],
    ["japan", { mm: [35, 45], guide: "https://www.mofa.go.jp/mofaj/toko/passport/pass_5.html" }],
    ["singapore-print", { mm: [35, 45],
      guide: "https://new-delhi.mfa.gov.sg/consular-services/citizens-services/application-renewal-of-singapore-passport/" }],
    ["singapore-upload", { pixels: [400, 514], guide: "https://www.ica.gov.sg/photo-guidelines",
      note: "400 × 514 px for ICA e-Services. Export as JPEG or PNG." }],
    ["malaysia-print", { mm: [35, 50],
      guide: "https://www.imi.gov.my/index.php/en/main-services/passport/malaysian-international-passport/",
      note: "Malaysia uses live capture at passport offices. Its printed-photo guidance specifies this size for children under 4." }],
    ["uae-print", { mm: [35, 45], guide: "https://icp.gov.ae/en/faq/",
      note: "The UAE passport authority specifies a white background." }],
    ["saudi-print", { mm: [40, 60],
      guide: "https://www.moi.gov.sa/wps/wcm/connect/991daa0042a728b3bc5bbcf19888f4e7/passports%2Bform.pdf?CACHEID=ROOTWORKSPACE-991daa0042a728b3bc5bbcf19888f4e7-mOK6Brl&MOD=AJPERES#page=1",
      note: "This size is listed on the Saudi passport paper form." }],
    ["postcard-portrait", { mm: [101.6, 152.4] }],
    ["postcard-landscape", { mm: [152.4, 101.6] }],
  ]);
  const maxSide = 8192;
  const maxPixels = 16 * 1024 * 1024;
  const maxSheetSide = 16384;
  const maxSheetPixels = 100_000_000;
  const pane = byId("image-editor");
  const tab = byId("btn-mode-image");
  const viewport = byId("image-preview-scroll");
  const preview = byId("image-preview");
  const frame = byId("image-preview-frame");
  const measureButton = byId("image-measure");
  const measureLayer = byId("image-measure-layer");
  const measureMarks = byId("image-measure-marks");
  const measureLine = byId("image-measure-line");
  const measureValue = byId("image-measure-value");
  const measureStatus = byId("image-measure-status");
  const millimetres = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  let ruler;
  const cropForm = byId("image-crop-options");
  const cropMark = byId("image-crop-mark");
  const cropHandles = Array.from(cropMark.querySelectorAll("button"));
  const minimumDragSize = 8;
  const cropButton = byId("image-crop");
  const manualSelect = byId("image-manual-select");
  const selectAll = byId("image-select-all");
  const cropApply = byId("image-crop-apply");
  const copyButton = byId("image-copy");
  const pdfButton = byId("image-to-pdf");
  const cropFields = Object.fromEntries(["x", "y", "width", "height"].map(key => [key, byId("image-crop-" + key)]));
  const input = byId("image-file-input");
  const settings = byId("image-settings");
  const width = byId("image-width");
  const height = byId("image-height");
  const keepRatio = byId("image-lock-ratio");
  const format = byId("image-format");
  const depth = byId("image-depth");
  const photoSize = byId("image-photo-size");
  const photoSettings = byId("image-photo-settings");
  const photoBorder = byId("image-photo-border");
  const photoFraming = byId("image-photo-framing");
  const photoSheet = byId("image-photo-sheet");
  const sheetControls = byId("image-sheet-controls");
  const sheetFilesInput = byId("image-sheet-files");
  const sheetAdd = byId("image-sheet-add");
  const sheetPhoto = byId("image-sheet-photo");
  const sheetPrint = byId("image-sheet-print");
  const sheetPaper = byId("image-sheet-paper");
  const sheetOrientation = byId("image-sheet-orientation");
  const sheetGap = byId("image-sheet-gap");
  const customSheetControls = byId("image-custom-sheet");
  const sheetMode = byId("image-sheet-layout");
  const sheetWidth = byId("image-sheet-width");
  const sheetHeight = byId("image-sheet-height");
  const sheetRatio = byId("image-sheet-ratio");
  const sheetResolution = byId("image-sheet-resolution");
  let lastSheetSide = sheetWidth;
  const sheetPapers = {
    postcard: { label: "4 × 6 in", mm: [152.4, 101.6] },
    a4: { label: "A4", mm: [210, 297] },
  };
  const sheetSlots = byId("image-sheet-slots");
  const sheetFiles = [];
  let sheetOrder;
  let sheetSelection;
  let sheetPointer;
  const photoNote = byId("image-photo-note");
  const photoGuide = byId("image-photo-guide");
  const webpOption = format.querySelector('[value="image/webp"]');
  const pngOption = format.querySelector('[value="image/png"]');
  const cameraButton = byId("image-camera-open");
  const cameraDialog = byId("image-camera-dialog");
  const cameraView = byId("image-camera-view");
  const cameraStatus = byId("image-camera-status");
  const cameraTake = byId("image-camera-take");
  const cameraNative = byId("image-camera-native");
  const cameraInput = byId("image-camera-file");
  let cameraRequest = 0;
  let cameraStream;
  let webpSupported = false;
  const target = byId("image-target");
  const targetUnit = byId("image-target-unit");
  const allowSmaller = byId("image-allow-smaller");
  const openButton = byId("image-open");
  const clearScreenButton = byId("image-clear-screen");
  const rectangleButton = byId("image-rectangle-select");
  const slicerButton = byId("image-dotted-slicer");
  const resizeButton = byId("image-resize");
  const saveButton = byId("image-save");
  const printPreviewButton = byId("image-print-preview");
  const printDialog = byId("image-print-dialog");
  let roomPrintImage;
  let previousPrintOptions;
  const printPage = byId("image-print-page");
  const printSetup = byId("image-print-setup");
  const printPaper = byId("image-print-paper");
  const printOrientation = byId("image-print-orientation");
  const printScale = byId("image-print-scale");
  const measurePaper = byId("image-measure-paper");
  const printPicture = byId("image-print-picture");
  const originalButton = byId("image-original");
  const fileOpenButton = byId("file-open-image");
  const fileSaveButton = byId("file-save-image");
  const fileSaveNowButton = byId("file-save-image-now");
  const saveDialog = byId("image-save-dialog");
  const saveName = byId("image-save-name");
  const destination = setupSaveDestination(saveDialog, "image-save", () => "Download");
  const message = byId("image-message");
  let source;
  let working;
  let result;
  let cropDrag;
  let showingOriginal = false;
  let openingNewImage = false;
  let busy = false;
  let zoom = 100;
  let lastDimension = width;

  function photoPreset() {
    return photoSizes.get(photoSize.value);
  }

  function photoDimensions(preset) {
    return preset.pixels || preset.mm.map(value => Math.round(value * pixelsPerInch / mmPerInch));
  }

  function physicalPhotoSize(preset) {
    return preset.mm || preset.pixels.map(value => value * mmPerInch / pixelsPerInch);
  }

  const presetMillimetres = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  for (const option of photoSize.options) {
    const preset = photoSizes.get(option.value);
    if (!preset?.pixels) continue;
    const size = physicalPhotoSize(preset).map(value => presetMillimetres.format(value)).join(" × ");
    option.textContent += " · " + size + " mm / " + preset.pixels.join(" × ") + " px";
  }

  function drawPhoto(context, picture, box, { border, fillFrame }) {
    const x = box.x + border, y = box.y + border;
    const width = box.width - 2 * border, height = box.height - 2 * border;
    const scaleX = width / picture.width, scaleY = height / picture.height;
    if (fillFrame) {
      const scale = Math.max(scaleX, scaleY);
      const sourceWidth = Math.min(picture.width, width / scale);
      const sourceHeight = Math.min(picture.height, height / scale);
      context.drawImage(picture.drawable, (picture.width - sourceWidth) / 2, (picture.height - sourceHeight) / 2,
        sourceWidth, sourceHeight, x, y, width, height);
      return;
    }
    const scale = Math.min(scaleX, scaleY);
    const fittedWidth = picture.width * scale, fittedHeight = picture.height * scale;
    context.drawImage(picture.drawable, x + (width - fittedWidth) / 2, y + (height - fittedHeight) / 2,
      fittedWidth, fittedHeight);
  }

  function wholeSheetPhoto(preset) {
    return !preset || (sheetPaper.value === "custom" && sheetMode.value === "single");
  }

  function photoSheetLayout(preset) {
    const custom = sheetPaper.value === "custom";
    if (custom && (!sheetWidth.validity.valid || !sheetHeight.validity.valid)) return null;
    const single = wholeSheetPhoto(preset);
    const density = custom ? Number(sheetResolution.value) : pixelsPerInch;
    const toPixels = mm => Math.round(mm * density / mmPerInch);
    const inches = custom ? [sheetWidth.valueAsNumber, sheetHeight.valueAsNumber] : null;
    const paper = custom ? {
      mm: inches.map(value => Number((value * mmPerInch).toFixed(4))),
    } : sheetPapers[sheetPaper.value];
    const gap = single ? 0 : toPixels(Number(sheetGap.value));
    const [tileWidth, tileHeight] = single ? [0, 0] : physicalPhotoSize(preset).map(toPixels);
    const rotated = [...paper.mm].reverse();
    const requestedOrientation = sheetOrientation.value;
    let orientations = custom ? [paper.mm] : [paper.mm, rotated];
    if (requestedOrientation !== "auto") {
      const landscape = paper.mm[0] > paper.mm[1];
      orientations = [(requestedOrientation === "landscape") === landscape ? paper.mm : rotated];
    }
    const layouts = orientations.map(printSize => {
      const [width, height] = printSize.map(toPixels);
      const photoWidth = single ? width : tileWidth;
      const photoHeight = single ? height : tileHeight;
      const printInches = custom ? (printSize === paper.mm ? inches : [...inches].reverse()) : null;
      const label = custom ? printInches.map(value => presetMillimetres.format(value)).join(" × ") + " in" : paper.label;
      return {
        width, height, photoWidth, photoHeight, density, gap, printSize, label, printInches, custom, single,
        columns: single ? 1 : Math.max(0, Math.floor((width - gap) / (photoWidth + gap))),
        rows: single ? 1 : Math.max(0, Math.floor((height - gap) / (photoHeight + gap))),
      };
    });
    return layouts.reduce((best, layout) => layout.columns * layout.rows > best.columns * best.rows ? layout : best);
  }

  function updatePhotoOptions(preset) {
    const photoMode = Boolean(preset || photoSheet.checked);
    pane.toggleAttribute("data-photo-preset", photoMode);
    photoBorder.closest("label").hidden = photoFraming.closest("label").hidden = !photoMode;
    width.readOnly = height.readOnly = photoMode;
    keepRatio.disabled = photoMode;
    webpOption.disabled = !webpSupported || photoMode;
    pngOption.disabled = Boolean(preset?.jpegOnly && !photoSheet.checked);
    if (photoMode && format.selectedOptions[0]?.disabled) format.value = "image/jpeg";
    photoNote.hidden = !photoMode;
    photoGuide.hidden = !preset?.guide;
    if (!photoMode) return;
    const borderOptions = preset?.pixels ? "upload" : "print";
    if (photoBorder.dataset.options !== borderOptions) {
      const sizes = preset?.pixels ? [0, 0.5, 1, 1.5, 2] : [0, 1, 2, 3, 5];
      photoBorder.replaceChildren(...sizes.map((size, index) =>
        new Option(presetMillimetres.format(size) + " mm", String(size), index === 2, index === 2)));
      photoBorder.dataset.options = borderOptions;
    }
    if (preset?.guide) photoGuide.href = preset.guide;
    const note = byId("image-photo-note-text");
    if (photoSheet.checked) {
      const sheet = photoSheetLayout(preset);
      note.textContent = sheet
        ? (sheet.single ? "One photo" : (sheet.columns * sheet.rows) + " slots") + " on " + sheet.label +
          (sheet.single ? "" : " · " + sheetGap.value + " mm cutting gap") +
          " · " + sheet.width + " × " + sheet.height + " px at " + sheet.density + " ppi"
        : "Enter a width and height from 1 to 120 inches.";
    } else note.textContent = preset.mm ? "300 ppi. Print at actual size. " + (preset.note || "")
      : preset.note + " Print size shown at 300 ppi.";
  }

  function outputImage() {
    return result || (!photoSheet.checked && !photoPreset() && working !== source ? working : undefined);
  }

  function visibleImage() {
    return showingOriginal ? source : result && (!result.sheet || cropForm.hidden) ? result : working;
  }

  function currentFile() {
    return (outputImage() || working)?.file;
  }

  function status(text = "", error = false) {
    message.textContent = text;
    message.hidden = !text;
    message.toggleAttribute("data-error", error);
  }

  function updateControls() {
    drawingTools.enable(Boolean(source&&!showingOriginal&&cropForm.hidden));
    byId("image-drawing").disabled=busy||!source||showingOriginal||!cropForm.hidden;
    pane.toggleAttribute("data-drawing",drawingTools.active);
    byId("image-paste").disabled=busy;
    byId("image-drawing-undo").disabled=busy||!drawingHistory.length;
    byId("image-drawing-redo").disabled=busy||!drawingRedo.length;
    const preset = photoPreset();
    for (const group of settings.querySelectorAll("fieldset")) group.disabled = busy || (!source && group !== photoSettings);
    updatePhotoOptions(preset);
    sheetControls.hidden = !photoSheet.checked || !cropForm.hidden;
    pane.toggleAttribute("data-sheet-layout", !sheetControls.hidden);
    const custom = sheetPaper.value === "custom";
    const single = wholeSheetPhoto(preset);
    customSheetControls.hidden = !custom;
    sheetMode.closest("label").hidden = !preset;
    for (const control of [sheetMode, sheetWidth, sheetHeight, sheetRatio, sheetResolution]) control.disabled = busy;
    sheetGap.closest("label").hidden = sheetAdd.hidden = sheetPhoto.hidden = byId("image-sheet-help").hidden = single;
    sheetAdd.disabled = busy || !source;
    sheetPaper.disabled = sheetOrientation.disabled = sheetGap.disabled = busy;
    sheetPhoto.disabled = busy || !result?.sheet || showingOriginal;
    sheetPrint.disabled = busy || showingOriginal || !result?.sheet?.layout.order.some(photo => photo !== null);
    for (const slot of sheetSlots.children) slot.disabled = busy;
    depth.hidden = format.value !== "image/png" || (photoSheet.checked && custom);
    allowSmaller.disabled = !target.value || Boolean(preset || photoSheet.checked);
    cameraButton.disabled = busy;
    resizeButton.textContent = busy && resizeButton.hasAttribute("data-encoding") ? "Preparing…"
      : photoSheet.checked ? "Prepare Sheet" : preset ? "Prepare Photo" : "Resize Image";
    const cropping = !cropForm.hidden;
    const measureImage = measurableImage();
    if (ruler?.image !== measureImage) ruler = undefined;
    measureButton.disabled = busy || !measureImage;
    measureButton.title = measureImage ? "Measure the print distance between two points in millimetres"
      : cropping ? "Finish cropping to measure the image"
      : showingOriginal ? "Return to the print preview to measure" : "Open an image to measure its print size";
    measureButton.setAttribute("aria-pressed", String(Boolean(ruler)));
    measureLayer.hidden = byId("image-measure-help").hidden = !ruler;
    updateMeasurePaper();
    sheetSlots.inert = Boolean(ruler);
    if (!ruler) measureStatus.textContent = "";
    showMeasurement();
    const validCrop = cropping && Boolean(selectedBounds());
    resizeButton.disabled = busy || !source || cropping;
    cropButton.disabled = clearScreenButton.disabled = busy || !source;
    manualSelect.disabled = selectAll.disabled = busy || !source;
    manualSelect.setAttribute("aria-pressed", String(cropping));
    openButton.disabled = fileOpenButton.disabled = rectangleButton.disabled = slicerButton.disabled = busy;
    openButton.textContent = source ? "Add Images…" : "Open Images…";
    openButton.title = source ? "Keep the current image and add more in Image Room" : "Open one image or arrange several in Image Room";
    saveButton.disabled = fileSaveButton.disabled = fileSaveNowButton.disabled = busy || !outputImage() || cropping;
    printPreviewButton.disabled = busy || !working || cropping || (photoSheet.checked && sheetPrint.disabled);
    originalButton.hidden = !outputImage();
    originalButton.disabled = busy || cropping;
    for (const field of Object.values(cropFields)) field.disabled = busy;
    for (const handle of cropHandles) handle.disabled = busy;
    cropApply.disabled = busy || !validCrop;
    byId("image-crop-cancel").disabled = busy;
    copyButton.disabled = busy || !source || (cropping && !validCrop);
    copyButton.textContent = "Copy";
    copyButton.title = "Copy a PNG to paste into any OfficeLite suite";
    pdfButton.disabled = busy || !source || (cropping && !validCrop);
    originalButton.textContent = showingOriginal ? "View Result" : "View Original";
    originalButton.setAttribute("aria-pressed", String(showingOriginal));
    if (!pane.hidden) {
      updatePrintControl();
      refreshOfficeZoom();
    }
  }

  function imageFilenameStem(filename) {
    return filename.replace(/\.[^.]+$/, "")
      .replace(/(?:-workspace)?\.(?:json|xlsx|docx|pdf|rtf|txt|md|markdown)$/i, "")
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim().slice(0, 109) || "OfficeLite";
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
    const image = visibleImage();
    if (!image || pane.hidden) return;
    const fit = Math.min(1, Math.max(1, viewport.clientWidth - 26) / image.width,
      Math.max(1, viewport.clientHeight - 26) / image.height);
    const scale = fit * zoom / 100;
    preview.width = Math.max(1, Math.round(image.width * scale));
    preview.height = Math.max(1, Math.round(image.height * scale));
    drawingBinding.refresh();
    showMeasurement();
  }

  function showPreview() {
    const image = visibleImage();
    frame.hidden = !image;
    byId("image-empty").hidden = Boolean(image);
    if (image) {
      if (preview.src !== image.url) preview.src = image.url;
      preview.alt = image === source ? "Original image preview" : image === result ? "Resized image preview" : "Cropped image preview";
    } else preview.removeAttribute("src");
    const sourceInfo = byId("image-source-info");
    sourceInfo.hidden = !source;
    if (source) sourceInfo.textContent = "Original " + imageInfo(source);
    const output = outputImage();
    const resultInfo = byId("image-result-info");
    resultInfo.hidden = !output;
    if (output) resultInfo.textContent = "Result " + imageInfo(output) +
      (output.depth ? " · " + output.depth + "-bit PNG" : "");
    sizePreview();
    showSheetSlots();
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
    drawingTools.set(false);
    ruler = undefined;
    pane.hidden = true;
    document.body.removeAttribute("data-image-tab");
    tab.setAttribute("aria-selected", "false");
    tab.tabIndex = -1;
  }

  function closeImage(image) {
    if (!image) return;
    image.picture?.close();
    URL.revokeObjectURL(image.url);
  }

  function clearScreen() {
    if (busy || !source) return;
    resetDrawingHistory();
    if (working !== source) closeImage(working);
    closeImage(source);
    source = working = undefined;
    openingNewImage = true;
    photoSize.value = "";
    photoSheet.checked = false;
    width.value = height.value = target.value = "";
    keepRatio.checked = true;
    allowSmaller.checked = false;
    lastDimension = width;
    zoom = 100;
    sheetFiles.length = 0;
    resetSheetPlacement();
    refreshSheetPhotoPicker();
    clearResult();
    setCropMode(false);
    viewport.scrollLeft = viewport.scrollTop = 0;
    refreshCurrentFileName();
    status();
    openButton.focus({ preventScroll: true });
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
    let picture;
    let preparePhoto = false;
    try {
      picture = await openOfficePicture(file, true);
      if (!picture.width || !picture.height || picture.width * picture.height > 50_000_000) {
        throw new Error("Choose an image under 50 megapixels.");
      }
      const type = picture.file.type;
      const original = { file: picture.file, picture, width: picture.width, height: picture.height,
        url: URL.createObjectURL(picture.file) };
      if (working !== source) closeImage(working);
      closeImage(source);
      resetDrawingHistory();
      source = working = original;
      openingNewImage = false;
      sheetFiles.length = 0;
      resetSheetPlacement();
      refreshSheetPhotoPicker();
      picture = null;
      setCropMode(false);
      [width.value, height.value] = fitDimensions(source.width, source.height);
      target.value = "";
      keepRatio.checked = true;
      lastDimension = width;
      allowSmaller.checked = false;
      const preset = photoPreset();
      if (preset) {
        [width.value, height.value] = photoDimensions(preset);
        format.value = "image/jpeg";
      } else {
        format.value = type in formats && !format.querySelector('option[value="' + type + '"]').disabled ? type : "image/png";
      }
      depth.value = "32";
      zoom = 100;
      clearResult();
      if (!pane.hidden) refreshCurrentFileName();
      status(type === "image/gif" ? "Resizing a GIF exports one frame." : "");
      preparePhoto = Boolean(preset || photoSheet.checked) && !(photoSheet.checked && sheetPaper.value === "custom");
    } catch (error) {
      picture?.close();
      status(error.message || "Could not open this image.", true);
    } finally {
      busy = false;
      updateControls();
    }
    if (preparePhoto) await resize();
  }

  function canvasBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob?.type === type) resolve(blob);
        else reject(new Error("This browser cannot export " + formats[type].label + "."));
      }, type, quality);
    });
  }

  async function jpegWithPrintDensity(blob, ppi) {
    const bytes = new Uint8Array(await blob.slice(0, 20).arrayBuffer());
    const jfif = [0x4a, 0x46, 0x49, 0x46, 0];
    const density = [1, ppi >> 8, ppi & 255, ppi >> 8, ppi & 255];
    if (bytes[2] === 255 && bytes[3] === 0xe0 && jfif.every((byte, index) => bytes[index + 6] === byte)) {
      bytes.set(density, 13);
      return new Blob([bytes, blob.slice(bytes.length)], { type: "image/jpeg" });
    }
    const segment = Uint8Array.from([255, 0xe0, 0, 16, ...jfif, 1, 2, ...density, 0, 0]);
    return new Blob([bytes.subarray(0, 2), segment, blob.slice(2)], { type: "image/jpeg" });
  }

  async function fitLossy(canvas, type, limit, ppi) {
    const encode = async quality => {
      const blob = await canvasBlob(canvas, type, quality);
      return ppi && type === "image/jpeg" ? jpegWithPrintDensity(blob, ppi) : blob;
    };
    const normal = await encode(0.92);
    if (!limit || normal.size <= limit) return normal;
    let low = 0.04;
    let high = 0.92;
    let best = await encode(low);
    if (best.size > limit) return best;
    for (let pass = 0; pass < 7; pass++) {
      const quality = (low + high) / 2;
      const candidate = await encode(quality);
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

  function pngDensityChunk(ppi) {
    const density = new Uint8Array(9);
    const fields = new DataView(density.buffer);
    const pixelsPerMeter = Math.round(ppi * 1000 / mmPerInch);
    fields.setUint32(0, pixelsPerMeter);
    fields.setUint32(4, pixelsPerMeter);
    fields.setUint8(8, 1);
    return pngChunk("pHYs", density);
  }

  async function encodePrintPng(canvas, ppi) {
    const blob = await canvasBlob(canvas, "image/png");
    // Set the physical resolution without allocating an additional full-size pixel buffer.
    let offset = 8;
    while (offset + 12 <= blob.size) {
      const header = new Uint8Array(await blob.slice(offset, offset + 8).arrayBuffer());
      const length = new DataView(header.buffer).getUint32(0) + 12;
      const type = String.fromCharCode(...header.subarray(4));
      if (type === "pHYs" || type === "IDAT") {
        const end = type === "pHYs" ? offset + length : offset;
        return new Blob([blob.slice(0, offset), pngDensityChunk(ppi), blob.slice(end)], { type: "image/png" });
      }
      offset += length;
    }
    throw new Error("Could not set the print resolution in the PNG.");
  }

  async function encodePng(canvas, depthBits, ppi) {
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
    if (ppi) parts.push(pngDensityChunk(ppi));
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

  function sheetPhotoName(index) {
    if (index === null) return "Empty";
    return index === 0 ? source.file.name : sheetFiles[index - 1].name;
  }

  function refreshSheetPhotoPicker() {
    const selection = sheetPhoto.value;
    while (sheetPhoto.options.length > 2) sheetPhoto.remove(2);
    if (!source) return;
    for (const [index, file] of [source.file, ...sheetFiles].entries()) {
      sheetPhoto.add(new Option(file.name, String(index)));
    }
    if (Array.from(sheetPhoto.options).some(option => option.value === selection)) sheetPhoto.value = selection;
  }

  function resetSheetPlacement() {
    sheetOrder = sheetSelection = sheetPointer = null;
    sheetPhoto.value = "move";
  }

  function photoSheetOrder(count) {
    const photos = sheetFiles.length + 1;
    const repeat = photos === 1 && (!sheetOrder || sheetOrder.every(photo => photo === 0));
    return Array.from({ length: count }, (_, index) => {
      if (repeat) return 0;
      if (sheetOrder) return sheetOrder[index] ?? null;
      return index < photos ? index : null;
    });
  }

  function sheetPhotoBox(layout, width, height, index) {
    const { gap, rows, columns } = layout;
    const gridWidth = columns * width + (columns - 1) * gap;
    const gridHeight = rows * height + (rows - 1) * gap;
    return {
      x: Math.floor((layout.width - gridWidth) / 2) + (index % columns) * (width + gap),
      y: Math.floor((layout.height - gridHeight) / 2) + Math.floor(index / columns) * (height + gap),
      width, height,
    };
  }

  async function drawPhotoSheet(context, original, request) {
    const { width, height, sheet } = request;
    const used = [...new Set(sheet.order)].filter(index => index !== null);
    for (const photoIndex of used) {
      let picture;
      try {
        picture = photoIndex === 0 ? original.picture : await openOfficePicture(sheetFiles[photoIndex - 1], true);
        if (picture.width * picture.height > 50_000_000) throw new Error("The image is larger than 50 megapixels.");
        for (const [slot, index] of sheet.order.entries()) {
          if (index !== photoIndex) continue;
          const box = sheetPhotoBox(sheet, width, height, slot);
          drawPhoto(context, picture, box, request);
        }
      } catch (error) {
        throw new Error(sheetPhotoName(photoIndex) + ": " + (error.message || "Could not prepare this photo."));
      } finally {
        if (photoIndex !== 0) picture?.close();
      }
    }
    if (sheet.single) return;
    context.lineWidth = 2;
    context.strokeStyle = "#5a5a5a";
    context.setLineDash([11, 7]);
    for (const [slot, index] of sheet.order.entries()) {
      if (index === null) continue;
      const { x, y } = sheetPhotoBox(sheet, width, height, slot);
      if (!sheet.gap) {
        context.strokeRect(x + 1, y + 1, width - 2, height - 2);
        continue;
      }
      // Put trim marks in the white space, aligned with the exact photo edges.
      const length = Math.floor(sheet.gap / 2) - 1;
      context.beginPath();
      for (const [left, dx] of [[x, -1], [x + width, 1]]) {
        for (const [top, dy] of [[y, -1], [y + height, 1]]) {
          context.moveTo(left + 2 * dx, top);
          context.lineTo(left + length * dx, top);
          context.moveTo(left, top + 2 * dy);
          context.lineTo(left, top + length * dy);
        }
      }
      context.stroke();
    }
    context.setLineDash([]);
  }

  function showSheetSlots() {
    const sheet = result?.sheet;
    sheetSlots.hidden = !sheet || sheet.layout.single || !photoSheet.checked || showingOriginal || !cropForm.hidden;
    if (sheetSlots.hidden) return;
    const { layout, photoWidth, photoHeight } = sheet;
    const fragment = document.createDocumentFragment();
    for (const [index, photo] of layout.order.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      const box = sheetPhotoBox(layout, photoWidth, photoHeight, index);
      Object.assign(button.style, {
        left: 100 * box.x / layout.width + "%", top: 100 * box.y / layout.height + "%",
        width: 100 * box.width / layout.width + "%", height: 100 * box.height / layout.height + "%",
      });
      button.dataset.slot = index;
      button.title = "Slot " + (index + 1) + " · " + sheetPhotoName(photo);
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-pressed", String(sheetSelection === index));
      button.toggleAttribute("data-empty", photo === null);
      fragment.append(button);
    }
    const focused = document.activeElement?.closest("#image-sheet-slots button");
    sheetSlots.replaceChildren(fragment);
    if (focused) sheetSlots.children[focused.dataset.slot]?.focus({ preventScroll: true });
    sheetSlots.toggleAttribute("data-placing", sheetPhoto.value !== "move");
  }

  async function editSheetSlot(index, from = null) {
    const sheet = result?.sheet?.layout;
    if (busy || !sheet || sheetSlots.hidden || index < 0 || index >= sheet.order.length) return;
    const order = [...sheet.order];
    if (from !== null && from !== index) {
      [order[from], order[index]] = [order[index], order[from]];
    } else if (sheetPhoto.value !== "move") {
      order[index] = sheetPhoto.value === "empty" ? null : Number(sheetPhoto.value);
    } else if (sheetSelection !== null && sheetSelection !== index) {
      [order[sheetSelection], order[index]] = [order[index], order[sheetSelection]];
    } else {
      sheetSelection = sheetSelection === index || order[index] === null ? null : index;
      for (const [slot, button] of Array.from(sheetSlots.children).entries()) {
        button.setAttribute("aria-pressed", String(slot === sheetSelection));
      }
      return;
    }
    const prior = sheetOrder;
    sheetOrder = order;
    sheetSelection = null;
    await resize();
    if (result?.sheet?.layout.order !== sheetOrder) sheetOrder = prior;
    if (!pane.hidden && !sheetSlots.hidden) sheetSlots.children[index]?.focus({ preventScroll: true });
  }

  function addPhotosToSheet(files) {
    if (busy || !working || !photoSheet.checked || !files.length) return;
    sheetFiles.push(...files);
    refreshSheetPhotoPicker();
    if (!sheetOrder || sheetOrder.every(photo => photo === 0)) sheetOrder = null;
    if (!result?.sheet || !sheetOrder) void resize();
  }

  async function renderImage(original, request) {
    let { width, height } = request;
    const sheet = request.sheet;
    if (sheet) ({ width, height } = sheet);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: request.type === "image/png" && !sheet?.custom });
    if (!context) throw new Error("Could not start the image renderer.");
    try {
      let blob;
      for (let pass = 0; pass < 9; pass++) {
        canvas.width = width;
        canvas.height = height;
        context.imageSmoothingQuality = "high";
        if (request.photo || request.type === "image/jpeg" || request.depth === 24) {
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, width, height);
        }
        if (sheet) {
          await drawPhotoSheet(context, original, request);
        } else if (request.photo) {
          drawPhoto(context, original.picture, { x: 0, y: 0, width, height }, request);
        } else {
          context.drawImage(original.picture.drawable, 0, 0, width, height);
        }
        if (sheet?.custom && context.getImageData(0, 0, 1, 1).data[3] !== 255) {
          throw new Error("This device cannot draw a sheet at this resolution. Choose a lower print resolution.");
        }
        if (request.type === "image/png") {
          blob = sheet?.custom ? await encodePrintPng(canvas, request.ppi) : await encodePng(canvas, request.depth, request.ppi);
        } else blob = await fitLossy(canvas, request.type, request.limit, request.ppi);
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
    resetDrawingHistory();
    const type = format.value;
    const preset = photoPreset();
    const sheet = photoSheet.checked ? photoSheetLayout(preset) : null;
    if (photoSheet.checked && !sheet) {
      if (sheetWidth.reportValidity()) sheetHeight.reportValidity();
      status("Enter a valid custom paper width and height.", true);
      return;
    }
    if (sheet) {
      if (Math.max(sheet.width, sheet.height) > maxSheetSide || sheet.width * sheet.height > maxSheetPixels) {
        status("This sheet exceeds the export limit. Reduce the paper size or print resolution.", true);
        return;
      }
      if (!sheet.columns || !sheet.rows) {
        status("No photos fit at this size. Use larger paper, a smaller cutting gap, or One large photo.", true);
        return;
      }
      sheet.order = sheet.single ? [0] : photoSheetOrder(sheet.columns * sheet.rows);
    }
    const ppi = sheet?.density || (preset ? pixelsPerInch : 0);
    const border = Math.ceil(Number(photoBorder.value) * ppi / mmPerInch);
    const request = { type, width: sheet?.photoWidth ?? width.valueAsNumber, height: sheet?.photoHeight ?? height.valueAsNumber,
      photo: Boolean(preset || sheet), border, fillFrame: photoFraming.value === "fill", sheet, ppi,
      printSize: sheet?.printSize || (preset && physicalPhotoSize(preset)),
      depth: type === "image/png" && !sheet?.custom ? Number(depth.value) : null,
      limit: target.value ? Math.floor(target.valueAsNumber * Number(targetUnit.value)) : 0,
      smaller: !preset && !sheet && allowSmaller.checked };
    if (!sheet && request.width * request.height > maxPixels) {
      status("Choose dimensions with a total of 16 megapixels or less.", true);
      return;
    }
    busy = true;
    resizeButton.dataset.encoding = "";
    updateControls();
    status("Preparing the preview…");
    try {
      const image = await renderImage(working, request);
      const stem = imageFilenameStem(source.file.name);
      const suffix = sheet?.custom ? (sheet.single ? "-print" : "-sheet") + "-" +
        sheet.printInches.join("x") + "in-" + sheet.density + "ppi"
        : sheet ? "-sheet" : preset ? "-" + photoSize.value : "-resized";
      const file = new File([image.blob], stem + suffix + formats[type].extension, { type });
      const url = URL.createObjectURL(file);
      if (result) URL.revokeObjectURL(result.url);
      result = { file, url, width: image.width, height: image.height, depth: request.depth, printSize: request.printSize,
        trimGuide: border > 0 && !sheet,
        sheet: sheet ? { layout: sheet, photoWidth: request.width, photoHeight: request.height } : null };
      officeAutoSave.image(file);
      if (sheet && !sheet.single) sheetOrder = sheet.order;
      showingOriginal = false;
      showPreview();
      if (request.limit && file.size > request.limit) {
        const advice = request.photo ? " Increase the size limit or select JPEG if available." : " Try a smaller resolution or a different format.";
        status("The result is above " + fileSize(request.limit) + "." + advice, true);
      } else if (!request.photo && (image.width !== request.width || image.height !== request.height)) {
        status("Dimensions reduced to meet the size target.");
      } else status();
    } catch (error) {
      status((error.message || "Could not resize this image.") + (sheet?.custom ? " Try a lower print resolution if needed." : ""), true);
    } finally {
      busy = false;
      resizeButton.removeAttribute("data-encoding");
      updateControls();
    }
  }

  function saveAs(keepName = false) {
    const output = outputImage();
    if (!output || busy || !cropForm.hidden || document.querySelector("dialog[open]")) return;
    fileMenu.open = false;
    byId("image-save-title").textContent = keepName ? "Save Image" : "Save Image As";
    saveName.value = output.file.name;
    saveName.setCustomValidity("");
    destination.reset();
    saveDialog.showModal();
    saveName.focus();
    saveName.setSelectionRange(0, saveName.value.lastIndexOf("."));
  }

  byId("image-save-form").addEventListener("submit", async event => {
    event.preventDefault();
    const file = outputImage()?.file;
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
      status(saved.message);
    }
  });

  const imagePrintMargin = 12;

  const printPapers = new Map();
  printPaper.replaceChildren();
  for (const [groupLabel, sizes, borderless] of [
    ["A series", [
      ["a0", "A0", [841, 1189]], ["a1", "A1", [594, 841]], ["a2", "A2", [420, 594]],
      ["a3", "A3", [297, 420]], ["a4", "A4", sheetPapers.a4.mm], ["a5", "A5", [148, 210]],
      ["a6", "A6", [105, 148]],
    ], false],
    ["Office paper", [
      ["letter", "Letter", [215.9, 279.4]], ["legal", "Legal", [215.9, 355.6]],
      ["tabloid", "Tabloid", [279.4, 431.8]],
    ], false],
    ["Postcard and photo paper", [
      ["postcard", "Postcard (100 × 148 mm)", [100, 148]], ["photo-4x6", "Photo 4 × 6 in", [101.6, 152.4]],
      ["photo-5x7", "Photo 5 × 7 in", [127, 177.8]], ["photo-8x10", "Photo 8 × 10 in", [203.2, 254]],
    ], true],
  ]) {
    const group = document.createElement("optgroup");
    group.label = groupLabel;
    for (const [key, label, mm] of sizes) {
      printPapers.set(key, { label, mm, borderless });
      group.append(new Option(label, key));
    }
    printPaper.append(group);
  }
  printPaper.value = "a4";

  function imagePrintLayout(image) {
    if (image.sheet) {
      const printSize = image.printSize;
      return { landscape: printSize[0] > printSize[1], printSize, pageSize: printSize,
        paper: image.sheet.layout.label, margin: 0, maxHeight: printSize[1], scale: 1 };
    }

    const { label: paper, mm: size, borderless } = printPapers.get(printPaper.value);
    const orientation = printOrientation.value;
    const landscape = orientation === "auto" ? image.width > image.height : orientation === "landscape";
    const pageSize = landscape ? [...size].reverse() : size;
    const [pageWidth, pageHeight] = pageSize;
    const composed = image.roomSelection !== undefined;
    const margin = composed || borderless ? 0 : imagePrintMargin;
    const maxHeight = pageHeight - margin * 2;
    const naturalSize = image.printSize || [image.width * mmPerInch / 96, image.height * mmPerInch / 96];
    const requested = Math.max(10, Math.min(100, Number(printScale.value) || 100)) / 100;
    const scale = Math.min(requested, (pageWidth - margin * 2) / naturalSize[0], maxHeight / naturalSize[1]);
    return { landscape, pageSize, paper, margin, maxHeight, scale, printSize: naturalSize.map(mm => mm * scale) };
  }

  function updateMeasurePaper() {
    measurePaper.hidden = !ruler;
    if (ruler) measurePaper.textContent = imagePrintLayout(ruler.image).paper + " print size at 100%. ";
  }

  function showPrintPage(image) {
    const { printSize, pageSize, paper, margin, scale } = imagePrintLayout(image);
    const [pageWidth, pageHeight] = pageSize;
    printSetup.hidden = Boolean(image.sheet);
    printPage.style.setProperty("--print-page-ratio", pageWidth / pageHeight);
    printPicture.style.width = printSize[0] / pageWidth * 100 + "%";
    printPicture.style.height = printSize[1] / pageHeight * 100 + "%";
    printPicture.style.top = margin / pageHeight * 100 + "%";
    printPicture.src = image.url;
    printPicture.toggleAttribute("data-photo-trim", image.trimGuide === true);
    const orientation = pageWidth > pageHeight ? "landscape" : "portrait";
    const scope = image.roomSelection === true ? "Selected rectangle · " : image.roomSelection === false ? "Full canvas · " : "";
    const trimSize = image.trimGuide ? " · Trim size " + printSize.map(mm => millimetres.format(mm)).join(" × ") + " mm" : "";
    byId("image-print-summary").textContent = scope + paper + " " + orientation + " · " +
      pageSize.join(" × ") + " mm" + trimSize + (image.sheet ? " · " + image.sheet.layout.density + " ppi" : "") +
      " · " + Math.floor(scale * 1000 + 1e-7) / 10 + "% content scale · Print at Actual size (100%)";
  }

  printPreviewButton.onclick = print;
  function print() {
    const image = outputImage() || working;
    if (!image || printDialog.open) return;
    if (photoSheet.checked && !result?.sheet) {
      status("Prepare the print sheet before printing.", true);
      return;
    }
    fileMenu.open = false;
    showPrintPage(image);
    printDialog.showModal();
  }
  function previewRoom(file, width, height, paperSize, selection) {
    if (printDialog.open) return;
    const image = { file, width, height, url: URL.createObjectURL(file), printSize: paperSize, roomSelection: selection };
    roomPrintImage = image;
    previousPrintOptions = { paper: printPaper.value, orientation: printOrientation.value, scale: printScale.value };
    printPaper.value = "a4";
    printOrientation.value = "auto";
    printScale.value = "100";
    showPrintPage(image);
    printDialog.showModal();
  }
  printPaper.onchange = printOrientation.onchange = printScale.onchange = () => {
    const image = roomPrintImage || outputImage() || working;
    if (image) showPrintPage(image);
    if (!ruler) return;
    ruler.printSize = imagePrintLayout(ruler.image).printSize;
    updateMeasurePaper();
    showMeasurement();
    if (ruler.start && ruler.end) measureStatus.textContent = "Distance " + measuredDistance(ruler) + ".";
  };
  printDialog.addEventListener("close", () => {
    printPicture.removeAttribute("src");
    if (roomPrintImage) {
      URL.revokeObjectURL(roomPrintImage.url);
      printPaper.value = previousPrintOptions.paper;
      printOrientation.value = previousPrintOptions.orientation;
      printScale.value = previousPrintOptions.scale;
      roomPrintImage = previousPrintOptions = undefined;
    }
  });
  byId("image-print-confirm").onclick = () => {
    const image = roomPrintImage || outputImage() || working;
    if (!image?.sheet && !printScale.reportValidity()) return;
    printDialog.close();
    void printImage(image);
  };

  async function printImage(image) {
    const file = image?.file;
    if (!file || busy || activePrintFrame) return;
    fileMenu.open = false;
    const { landscape, printSize, pageSize, paper, margin, maxHeight } = imagePrintLayout(image);
    try {
      await openOfficePrintFrame(file.name, landscape ? 1031 : 702, (doc, blobUrl) => {
        const css = doc.createElement("style");
        const pageRule = pageSize.map(value => value + "mm").join(" ") + ";margin:" + margin + "mm";
        const maximum = margin ? maxHeight + "mm" : "none";
        css.textContent = "@page{size:" + pageRule + "}body{margin:0;text-align:center}img{display:block;margin:0 auto;" +
          "max-width:100%;max-height:" + maximum + ";object-fit:contain}";
        const picture = doc.createElement("img");
        picture.src = blobUrl(file);
        picture.alt = "Image to print";
        picture.style.width = printSize[0] + "mm";
        picture.style.height = printSize[1] + "mm";
        if (image.trimGuide) picture.style.outline = "0.2mm dashed #777";
        doc.head.append(css);
        doc.body.append(picture);
      }, () => status("Choose " + paper + " paper and Actual size (100%) in the print dialog."));
    } catch {
      status("Could not prepare the image for printing.", true);
    }
  }

  function measurableImage() {
    if (!showingOriginal && cropForm.hidden && (!photoSheet.checked || result?.sheet)) return visibleImage();
  }

  function measurementEdges(image) {
    const edges = { x: new Set([0, image.width]), y: new Set([0, image.height]) };
    if (image.sheet) {
      const { layout, photoWidth, photoHeight } = image.sheet;
      for (const [slot, photo] of layout.order.entries()) {
        if (photo === null) continue;
        const box = sheetPhotoBox(layout, photoWidth, photoHeight, slot);
        edges.x.add(box.x).add(box.x + box.width);
        edges.y.add(box.y).add(box.y + box.height);
      }
    }
    return edges;
  }

  function measurePosition(event) {
    const rect = measureLayer.getBoundingClientRect();
    const { image, edges } = ruler;
    const scaleX = image.width / rect.width, scaleY = image.height / rect.height;
    return {
      x: snapMeasurement(clampCrop((event.clientX - rect.left) * scaleX, 0, image.width), edges.x, 6 * scaleX),
      y: snapMeasurement(clampCrop((event.clientY - rect.top) * scaleY, 0, image.height), edges.y, 6 * scaleY),
    };
  }

  function snapMeasurement(value, edges, tolerance) {
    let nearest = value;
    for (const edge of edges) {
      const distance = Math.abs(value - edge);
      if (distance <= tolerance) {
        nearest = edge;
        tolerance = distance;
      }
    }
    return nearest;
  }

  function measuredDistance({ image, printSize, start, end }) {
    const dx = (end.x - start.x) * printSize[0] / image.width;
    const dy = (end.y - start.y) * printSize[1] / image.height;
    return millimetres.format(Math.hypot(dx, dy)) + " mm";
  }

  function showMeasurement() {
    const hasPoints = ruler?.start && ruler?.end && ruler.image === measurableImage();
    measureMarks.hidden = !hasPoints;
    if (!hasPoints) return;
    const { image, start, end } = ruler;
    const scaleX = preview.width / image.width, scaleY = preview.height / image.height;
    const x = start.x * scaleX, y = start.y * scaleY;
    const dx = (end.x - start.x) * scaleX, dy = (end.y - start.y) * scaleY;
    const position = (element, left, top) => {
      element.style.left = left + "px";
      element.style.top = top + "px";
    };
    position(measureLine, x, y);
    measureLine.style.width = Math.hypot(dx, dy) + "px";
    measureLine.style.transform = "rotate(" + Math.atan2(dy, dx) + "rad)";
    position(byId("image-measure-start"), x, y);
    position(byId("image-measure-end"), x + dx, y + dy);
    const labelX = preview.width < 84 ? preview.width / 2 : clampCrop(x + dx / 2, 42, preview.width - 42);
    const labelY = y + dy / 2;
    position(measureValue, labelX, labelY);
    measureValue.toggleAttribute("data-below", labelY < 32);
    measureValue.textContent = measuredDistance(ruler);
  }

  function updateMeasurement(event) {
    if (!ruler || ruler.pointer !== event.pointerId) return;
    const point = measurePosition(event);
    if (event.shiftKey) {
      const dx = Math.abs(point.x - ruler.start.x) * preview.width / ruler.image.width;
      const dy = Math.abs(point.y - ruler.start.y) * preview.height / ruler.image.height;
      if (dx >= dy) point.y = ruler.start.y;
      else point.x = ruler.start.x;
    }
    ruler.end = point;
    showMeasurement();
  }

  measureButton.onclick = () => {
    if (measureButton.disabled) return;
    const image = measurableImage();
    ruler = ruler ? undefined : { image, printSize: imagePrintLayout(image).printSize, edges: measurementEdges(image) };
    updateControls();
  };
  measureLayer.onpointerdown = event => {
    if (!ruler || busy || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    viewport.focus({ preventScroll: true });
    ruler.pointer = event.pointerId;
    ruler.start = ruler.end = measurePosition(event);
    measureStatus.textContent = "";
    measureLayer.setPointerCapture(event.pointerId);
    showMeasurement();
  };
  measureLayer.onpointermove = updateMeasurement;
  measureLayer.onpointerup = event => {
    if (ruler?.pointer !== event.pointerId) return;
    updateMeasurement(event);
    ruler.pointer = undefined;
    measureStatus.textContent = "Distance " + measuredDistance(ruler) + ".";
  };
  measureLayer.onlostpointercapture = () => {
    if (ruler) ruler.pointer = undefined;
  };

  function pickImages(multiple) {
    if (busy) return;
    fileMenu.open = false;
    input.multiple = multiple;
    input.click();
  }

  function openImages(files, arrangement) {
    if (!files.length || busy) return;
    if (arrangement && (source || files.length > 1 || (!openingNewImage && officeImageRoom.hasImages()))) {
      openingNewImage = false;
      officeImageRoom.openFiles(files, currentFile());
    } else void openFile(files[0]);
  }

  function stopCamera() {
    ++cameraRequest;
    cameraStream?.getTracks().forEach(track => track.stop());
    cameraStream = undefined;
    cameraView.srcObject = null;
    cameraView.hidden = true;
    cameraTake.disabled = true;
  }

  async function openCamera() {
    if (busy || document.querySelector("dialog[open]")) return;
    cameraStatus.textContent = "Starting the camera…";
    cameraNative.hidden = true;
    cameraDialog.showModal();
    const request = ++cameraRequest;
    try {
      const stream = await navigator.mediaDevices?.getUserMedia({
        video: { facingMode: { ideal: "user" }, width: { ideal: 1920 }, height: { ideal: 1440 } },
        audio: false,
      });
      if (!stream) throw new Error("Camera unavailable.");
      if (request !== cameraRequest || !cameraDialog.open) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      cameraStream = stream;
      cameraView.srcObject = stream;
      cameraView.hidden = false;
      await cameraView.play();
      if (request !== cameraRequest || !cameraDialog.open) return;
      cameraStatus.textContent = "Center your head and shoulders in the frame.";
      cameraTake.disabled = false;
    } catch {
      if (request !== cameraRequest || !cameraDialog.open) return;
      stopCamera();
      cameraStatus.textContent = "The camera could not open here. Use your device camera or open a saved photo.";
      cameraNative.hidden = false;
    }
  }

  cameraButton.onclick = () => void openCamera();
  cameraDialog.onclose = stopCamera;
  window.addEventListener("pagehide", stopCamera);
  byId("image-camera-close").onclick = () => cameraDialog.close();
  cameraNative.onclick = () => cameraInput.click();
  cameraInput.onchange = () => {
    const [file] = cameraInput.files;
    cameraInput.value = "";
    if (!file) return;
    cameraDialog.close();
    void openFile(file);
  };
  cameraTake.onclick = async () => {
    if (!cameraStream || !cameraView.videoWidth) return;
    const request = cameraRequest;
    cameraTake.disabled = true;
    const canvas = document.createElement("canvas");
    canvas.width = cameraView.videoWidth;
    canvas.height = cameraView.videoHeight;
    try {
      canvas.getContext("2d").drawImage(cameraView, 0, 0);
      const photo = await canvasBlob(canvas, "image/jpeg", 0.95);
      if (request !== cameraRequest || !cameraDialog.open) return;
      cameraDialog.close();
      await openFile(new File([photo], "Camera photo.jpg", { type: "image/jpeg" }));
    } catch {
      if (request === cameraRequest && cameraDialog.open) {
        cameraStatus.textContent = "Could not capture a photo. Try again.";
        cameraTake.disabled = false;
      }
    } finally {
      canvas.width = canvas.height = 1;
    }
  };

  openButton.onclick = () => pickImages(true);
  clearScreenButton.onclick = () => { if(!busy&&source&&confirm("Clear the image editor?"))clearScreen(); };
  fileOpenButton.onclick = () => pickImages(false);
  rectangleButton.onclick = () => officeImageRoom.openSelection(currentFile());
  slicerButton.onclick = () => officeImageRoom.openSlice(currentFile());
  input.onchange = () => {
    const files = Array.from(input.files);
    input.value = "";
    openImages(files, input.multiple);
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
    const files = Array.from(event.dataTransfer.files);
    if (photoSheet.checked && working && !wholeSheetPhoto(photoPreset())) void addPhotosToSheet(files);
    else openImages(files, true);
  });
  settings.addEventListener("input", event => {
    const field = event.target;
    if (field === photoSize) {
      const preset = photoPreset();
      photoSheet.checked = false;
      resetSheetPlacement();
      if (working) {
        [width.value, height.value] = preset ? photoDimensions(preset) : fitDimensions(working.width, working.height);
      }
      if (preset) format.value = "image/jpeg";
    }
    const changingDimension = field === width || field === height;
    if (changingDimension) lastDimension = field;
    if (field === keepRatio && !keepRatio.checked) return;
    if (source && keepRatio.checked && (changingDimension || field === keepRatio) &&
        lastDimension.validity.valid) {
      const editingWidth = lastDimension === width;
      const ratio = editingWidth ? working.height / working.width : working.width / working.height;
      const otherDimension = editingWidth ? height : width;
      otherDimension.value = Math.max(1, Math.round(lastDimension.valueAsNumber * ratio));
    }
    clearResult();
    status();
    const preparePhoto = ([photoSize, photoBorder, photoFraming].includes(field) && (photoPreset() || photoSheet.checked)) ||
      (field === photoSheet && photoSheet.checked);
    if (preparePhoto && working && !(photoSheet.checked && sheetPaper.value === "custom") && settings.reportValidity()) void resize();
  });
  settings.addEventListener("submit", event => {
    event.preventDefault();
    void resize();
  });
  originalButton.onclick = () => {
    showingOriginal = !showingOriginal;
    showPreview();
  };
  function updateCropMark() {
    const image = visibleImage();
    const { x, y, width, height } = cropFields;
    x.max = image.width - 1;
    y.max = image.height - 1;
    width.max = image.width - (x.valueAsNumber || 0);
    height.max = image.height - (y.valueAsNumber || 0);
    const bounds = selectedBounds();
    cropMark.hidden = !bounds;
    if (bounds) {
      const left = bounds.x / image.width;
      const top = bounds.y / image.height;
      const right = (image.width - bounds.x - bounds.width) / image.width;
      const bottom = (image.height - bounds.y - bounds.height) / image.height;
      cropMark.style.inset = [top, right, bottom, left].map(value => 100 * value + "%").join(" ");
      preview.style.setProperty("--image-crop-clip", "inset(" + cropMark.style.inset + ")");
    } else preview.style.removeProperty("--image-crop-clip");
    updateControls();
  }

  function selectedBounds() {
    if (cropForm.hidden || Object.values(cropFields).some(field =>
        !Number.isInteger(field.valueAsNumber) || field.valueAsNumber < Number(field.min) ||
        field.valueAsNumber > Number(field.max))) return null;
    return Object.fromEntries(Object.entries(cropFields).map(([name, field]) => [name, field.valueAsNumber]));
  }

  function setCropMode(active) {
    if(active)drawingTools.set(false);
    cropDrag = null;
    cropForm.hidden = byId("image-crop-help").hidden = !active;
    settings.hidden = active;
    pane.toggleAttribute("data-cropping", active);
    if (result?.sheet) showPreview();
    else showSheetSlots();
    cropButton.setAttribute("aria-expanded", String(active));
    if (!active) {
      cropMark.hidden = true;
      preview.style.removeProperty("--image-crop-clip");
      updateControls();
      return;
    }
    const image = visibleImage();
    setCropBounds({ x: 0, y: 0, width: image.width, height: image.height });
  }

  function setCropBounds({ x, y, width, height }) {
    cropFields.x.value = x;
    cropFields.y.value = y;
    cropFields.width.value = width;
    cropFields.height.value = height;
    updateCropMark();
  }

  function cropPoint(event, rect, image) {
    return {
      x: Math.round((event.clientX - rect.left) / rect.width * image.width),
      y: Math.round((event.clientY - rect.top) / rect.height * image.height),
    };
  }

  function clampCrop(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
  }

  function resizeCropCorner(corner, bounds, dx, dy, image, minWidth = 1, minHeight = 1) {
    let left = bounds.x, top = bounds.y, right = left + bounds.width, bottom = top + bounds.height;
    const limitWidth = Math.min(minWidth, bounds.width);
    const limitHeight = Math.min(minHeight, bounds.height);
    if (corner.endsWith("w")) left = clampCrop(left + dx, 0, right - limitWidth);
    else right = clampCrop(right + dx, left + limitWidth, image.width);
    if (corner.startsWith("n")) top = clampCrop(top + dy, 0, bottom - limitHeight);
    else bottom = clampCrop(bottom + dy, top + limitHeight, image.height);
    setCropBounds({ x: left, y: top, width: right - left, height: bottom - top });
  }

  function moveCropDrag(event, complete = false) {
    if (cropDrag?.pointer !== event.pointerId || busy) return;
    const { rect, image, corner, start, bounds, minWidth, minHeight } = cropDrag;
    const pointer = cropPoint(event, rect, image);
    if (corner) {
      resizeCropCorner(corner, bounds, pointer.x - start.x, pointer.y - start.y, image, minWidth, minHeight);
      return;
    }
    const end = { x: clampCrop(pointer.x, 0, image.width), y: clampCrop(pointer.y, 0, image.height) };
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);
    if (width < minWidth || height < minHeight) {
      if (complete && bounds) setCropBounds(bounds);
      return;
    }
    setCropBounds({ x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width, height });
  }

  async function selectionPng(image, bounds) {
    const area = bounds || { x: 0, y: 0, width: image.width, height: image.height };
    if (area.width > maxSide || area.height > maxSide || area.width * area.height > maxPixels) {
      throw new Error("Select a smaller area or resize the image first.");
    }
    if (!bounds && image.file.type === "image/png") return image.file;
    const picture = image.picture || await bitmapOfficePicture(image.file);
    const canvas = document.createElement("canvas");
    canvas.width = area.width;
    canvas.height = area.height;
    try {
      canvas.getContext("2d").drawImage(picture.drawable, area.x, area.y, area.width, area.height,
        0, 0, area.width, area.height);
      const blob = await canvasBlob(canvas, "image/png");
      const stem = imageFilenameStem(source.file.name);
      return new File([blob], stem + (bounds ? "-crop" : "") + ".png", { type: "image/png" });
    } finally {
      if (picture !== image.picture) picture.close();
      canvas.width = canvas.height = 1;
    }
  }

  async function useImage(action) {
    const image = visibleImage();
    const bounds = selectedBounds();
    if (!image || busy || (!cropForm.hidden && !bounds)) return;
    let preparePhoto = false;
    busy = true;
    updateControls();
    status(action === "copy" ? "Copying image…" : action === "pdf" ? "Preparing image for PDF…" : "Applying crop…");
    try {
      if (action === "copy") {
        // Start Clipboard.write in the user gesture, including on WebKit.
        const png = selectionPng(image, bounds);
        void png.catch(() => {});
        const system=await officeDrawing.copyImage(png);
        status(system?(bounds?"Selection copied as PNG.":"Image copied as PNG."):"Image copied in OfficeLite. Use Paste in any suite.");
      } else if (action === "pdf") {
        const file = bounds ? await selectionPng(image, bounds) : image.file;
        const added = await addEditorImageToPdf(file);
        status(added ? "Image added to PDF." : "");
      } else {
        resetDrawingHistory();
        const file = await selectionPng(image, bounds);
        const picture = await bitmapOfficePicture(file);
        if (working !== source) closeImage(working);
        working = { file, picture, width: bounds.width, height: bounds.height,
          url: URL.createObjectURL(file) };
        officeAutoSave.image(file);
        const preset = photoPreset();
        [width.value, height.value] = preset ? photoDimensions(preset) : [working.width, working.height];
        lastDimension = width;
        zoom = 100;
        setCropMode(false);
        clearResult();
        viewport.scrollLeft = viewport.scrollTop = 0;
        cropButton.focus({ preventScroll: true });
        const customSheet = photoSheet.checked && sheetPaper.value === "custom";
        preparePhoto = Boolean(preset || photoSheet.checked) && !customSheet;
        if (!preparePhoto) status(customSheet ? "Crop applied. Choose Prepare Sheet to update the print sheet."
          : "Crop applied. Save As to save the cropped PNG.");
      }
    } catch (error) {
      status(action === "copy" && error.name === "NotAllowedError"
        ? "Clipboard access is unavailable. Use Add to PDF or save the image." : error.message, true);
    } finally {
      busy = false;
      updateControls();
    }
    if (preparePhoto) void resize();
  }

  sheetAdd.onclick = () => sheetFilesInput.click();
  sheetFilesInput.onchange = () => {
    const files = Array.from(sheetFilesInput.files);
    sheetFilesInput.value = "";
    addPhotosToSheet(files);
  };
  sheetPhoto.onchange = () => {
    sheetSelection = null;
    showSheetSlots();
  };
  function changeSheetOptions() {
    sheetSelection = null;
    clearResult();
    status();
    if (!working) return;
    if (sheetPaper.value === "custom") status("Choose Prepare Sheet to preview the selected dimensions.");
    else if (settings.reportValidity()) void resize();
  }

  sheetPaper.onchange = sheetOrientation.onchange = sheetGap.onchange = changeSheetOptions;
  customSheetControls.addEventListener("input", event => {
    const field = event.target;
    if (field === sheetWidth || field === sheetHeight) lastSheetSide = field;
    if ([sheetWidth, sheetHeight, sheetRatio].includes(field) && sheetRatio.value && lastSheetSide.validity.valid) {
      const [w, h] = sheetRatio.value.split(":").map(Number);
      const editingWidth = lastSheetSide === sheetWidth;
      const otherSide = editingWidth ? sheetHeight : sheetWidth;
      otherSide.value = Number((lastSheetSide.valueAsNumber * (editingWidth ? h / w : w / h)).toFixed(4));
    }
    changeSheetOptions();
  });
  sheetPrint.onclick = () => void print();
  sheetSlots.onclick = event => {
    if (event.detail !== 0) return;
    const button = event.target.closest("button[data-slot]");
    if (button) void editSheetSlot(Number(button.dataset.slot));
  };
  sheetSlots.onpointerdown = event => {
    const slot = event.target.closest("button[data-slot]");
    if (busy || !slot || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    slot.focus({ preventScroll: true });
    sheetPointer = { id: event.pointerId, slot: Number(slot.dataset.slot) };
    sheetSlots.setPointerCapture(event.pointerId);
  };
  sheetSlots.onpointerup = event => {
    if (sheetPointer?.id !== event.pointerId) return;
    const from = sheetPointer.slot;
    sheetPointer = null;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("#image-sheet-slots button");
    if (!target) return;
    const to = Number(target.dataset.slot);
    const canMove = sheetPhoto.value === "move" && result?.sheet?.layout.order[from] !== null;
    void editSheetSlot(to, canMove ? from : null);
  };
  sheetSlots.onlostpointercapture = () => { sheetPointer = null; };

  cropButton.onclick = () => setCropMode(cropForm.hidden);
  manualSelect.onclick = () => setCropMode(cropForm.hidden);
  selectAll.onclick = () => {
    if (!source || busy) return;
    if (cropForm.hidden) setCropMode(true);
    else {
      const image = visibleImage();
      setCropBounds({ x: 0, y: 0, width: image.width, height: image.height });
    }
    status("Selected the complete image.");
  };
  byId("image-crop-cancel").onclick = () => {
    setCropMode(false);
    cropButton.focus();
  };
  cropForm.addEventListener("input", updateCropMark);
  cropForm.onsubmit = event => {
    event.preventDefault();
    void useImage("crop");
  };
  frame.onpointerdown = event => {
    if (cropForm.hidden || busy || event.button !== 0 || !event.isPrimary) return;
    const rect = preview.getBoundingClientRect();
    const image = visibleImage();
    const bounds = selectedBounds();
    const corner = bounds && event.target.closest("[data-crop-corner]")?.dataset.cropCorner;
    const point = cropPoint(event, rect, image);
    const start = corner ? point : { x: clampCrop(point.x, 0, image.width), y: clampCrop(point.y, 0, image.height) };
    cropDrag = { pointer: event.pointerId, rect, image, start, bounds, corner,
      minWidth: Math.min(image.width, Math.ceil(minimumDragSize * image.width / rect.width)),
      minHeight: Math.min(image.height, Math.ceil(minimumDragSize * image.height / rect.height)) };
    frame.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  frame.onpointermove = event => moveCropDrag(event);
  frame.onpointerup = event => {
    moveCropDrag(event, true);
    if (cropDrag?.pointer === event.pointerId) cropDrag = null;
  };
  frame.onpointercancel = event => {
    if (cropDrag?.pointer === event.pointerId && cropDrag.bounds) setCropBounds(cropDrag.bounds);
  };
  frame.onlostpointercapture = () => { cropDrag = null; };
  cropMark.onkeydown = event => {
    const corner = event.target.dataset.cropCorner;
    const bounds = selectedBounds();
    if (!corner || !bounds || busy || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    const step = event.shiftKey ? 10 : 1;
    const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
    const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
    event.preventDefault();
    resizeCropCorner(corner, bounds, dx, dy, visibleImage());
  };
  copyButton.onclick = () => void useImage("copy");
  pdfButton.onclick = () => void useImage("pdf");
  viewport.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a" && !selectAll.disabled) {
      event.preventDefault();
      selectAll.click();
      return;
    }
    if (event.key === "Escape" && ruler) {
      event.preventDefault();
      ruler = undefined;
      updateControls();
      measureButton.focus({ preventScroll: true });
    } else if (event.key === "Escape" && !cropForm.hidden && !busy) {
      event.preventDefault();
      setCropMode(false);
      cropButton.focus();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c" && !copyButton.disabled) {
      event.preventDefault();
      void useImage("copy");
    }
  });
  saveButton.onclick = fileSaveButton.onclick = () => saveAs();
  fileSaveNowButton.onclick = () => saveAs(true);
  byId("image-save-cancel").onclick = () => saveDialog.close();
  saveName.oninput = () => saveName.setCustomValidity("");
  new ResizeObserver(sizePreview).observe(viewport);

  let drawingBase=null, drawingStrokes=[],drawingPreviewCanvas;
  const drawingHistory=[],drawingRedo=[];
  const drawingTools=officeDrawing.toolbar(byId("image-drawing"),pane.querySelector(".image-tools"),active=>{
    if(active){ruler=undefined;if(!cropForm.hidden)setCropMode(false);}
    else drawingBinding.clear();
    updateControls();
    if(active)status("Choose a drawing tool and drag on the image.");
  });
  function resetDrawingHistory(){
    drawingTools.set(false,false);drawingBinding.clear();
    drawingBase?.picture?.close();drawingBase=null;drawingStrokes=[];drawingHistory.length=drawingRedo.length=0;
    drawingPreviewCanvas?.remove();drawingPreviewCanvas=null;preview.style.visibility="";
  }
  async function renderDrawing(next,reason){
    if(busy||!visibleImage())return false;
    const initial=visibleImage();
    if(!drawingBase)drawingBase={file:initial.file,width:initial.width,height:initial.height,printSize:initial.printSize};
    const base=drawingBase,bitmap=document.createElement("canvas");
    busy=true;
    updateControls();
    let picture;
    try{
      bitmap.width=base.width;bitmap.height=base.height;
      const ctx=bitmap.getContext("2d");
      picture=base.picture || await bitmapOfficePicture(base.file);
      base.picture=picture;
      ctx.drawImage(picture.drawable,0,0);
      for(const drawing of next)officeDrawing.paint(ctx,drawing);
      const blob=await canvasBlob(bitmap,"image/png");
      const file=new File([blob],imageFilenameStem(source.file.name)+"-drawing.png",{type:"image/png"});
      const prepared=await bitmapOfficePicture(file);
      if(working!==source)closeImage(working);
      if(result)URL.revokeObjectURL(result.url);
      working={file,picture:prepared,width:base.width,height:base.height,url:URL.createObjectURL(file)};
      result={file,width:base.width,height:base.height,url:URL.createObjectURL(file),printSize:base.printSize};
      drawingStrokes=next;
      [width.value,height.value]=[base.width,base.height];
      showingOriginal=false;
      officeAutoSave.image(file);
      showPreview();status(reason);
      return true;
    }catch(error){status(error.message||"Could not apply the drawing.",true);return false;}
    finally{bitmap.width=bitmap.height=1;busy=false;updateControls();drawingBinding.refresh();}
  }
  async function editDrawing(next,reason){
    const before=drawingStrokes;
    if(await renderDrawing(next,reason)){drawingHistory.push(before);if(drawingHistory.length>40)drawingHistory.shift();drawingRedo.length=0;updateControls();}
  }
  async function drawingHistoryStep(redo){
    const from=redo?drawingRedo:drawingHistory,to=redo?drawingHistory:drawingRedo;
    const next=from.at(-1),before=drawingStrokes;
    if(next&&await renderDrawing(next,redo?"Drawing redone.":"Drawing undone.")){from.pop();to.push(before);updateControls();}
  }
  function previewDrawing(item,replacement){
    if(!item){drawingPreviewCanvas?.remove();drawingPreviewCanvas=null;preview.style.visibility="";return true;}
    if(!drawingBase?.picture)return false;
    if(!drawingPreviewCanvas){
      drawingPreviewCanvas=document.createElement("canvas");
      drawingPreviewCanvas.className="office-drawing-preview";
      drawingPreviewCanvas.style.zIndex="8";
      frame.append(drawingPreviewCanvas);
      preview.style.visibility="hidden";
    }
    const canvas=drawingPreviewCanvas,rect=frame.getBoundingClientRect();
    const pixelRatio=Math.min(devicePixelRatio||1,2);
    const w=Math.max(1,Math.round(rect.width*pixelRatio)),h=Math.max(1,Math.round(rect.height*pixelRatio));
    if(canvas.width!==w)canvas.width=w;
    if(canvas.height!==h)canvas.height=h;
    const ctx=canvas.getContext("2d");
    ctx.setTransform(w/drawingBase.width,0,0,h/drawingBase.height,0,0);
    ctx.clearRect(0,0,drawingBase.width,drawingBase.height);
    ctx.drawImage(drawingBase.picture.drawable,0,0,drawingBase.width,drawingBase.height);
    for(const drawing of drawingStrokes)officeDrawing.paint(ctx,drawing===item?replacement:drawing);
    return true;
  }
  const drawingBinding=officeDrawing.bind(frame,frame,drawingTools,{
    enabled:()=>!busy&&Boolean(visibleImage()),size:()=>visibleImage(),
    items:()=>drawingStrokes,drawing:item=>item,
    status:message=>status(message),
    copyLasso:async points=>{const picture=await bitmapOfficePicture(visibleImage().file);try{return await officeDrawing.clippedImage(picture.drawable,points,{x:0,y:0,width:visibleImage().width,height:visibleImage().height});}finally{picture.close();}},
    add:d=>editDrawing([...drawingStrokes,d],"Drawing added."),
    erase:items=>editDrawing(drawingStrokes.filter(d=>!items.has(d)),"Drawing erased."),
    replace:(item,replacement)=>editDrawing(drawingStrokes.map(d=>d===item?replacement:d),"Drawing position updated."),
    preview:previewDrawing
  });
  byId("image-drawing-undo").onclick=()=>void drawingHistoryStep(false);
  byId("image-drawing-redo").onclick=()=>void drawingHistoryStep(true);
  byId("image-paste").onclick=async()=>{
    try{await officeDrawing.pasteImages(files=>openImages(files,false));}
    catch(error){status(error.message||"Press Ctrl+V to paste an image.",true);}
  };
  document.addEventListener("paste",event=>{
    if(pane.hidden||busy||byId("image-room").open||event.target.closest?.("input,textarea,[contenteditable]"))return;
    const files=Array.from(event.clipboardData.files).filter(file=>file.type.startsWith("image/"));
    if(officeDrawing.hasImageCopy(true)||(!files.length&&!event.clipboardData.getData("text/plain")&&officeDrawing.hasImageCopy())){event.preventDefault();byId("image-paste").click();return;}
    if(files.length){event.preventDefault();void openImages(files,false);}
  });
  pane.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&drawingTools.active){event.preventDefault();drawingTools.set(false);}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="v"&&officeDrawing.hasImageCopy(true)&&!event.target.matches("input,select,textarea")){event.preventDefault();byId("image-paste").click();return;}
    if((event.ctrlKey||event.metaKey)&&!event.target.matches("input,select,textarea")&&["z","y"].includes(event.key.toLowerCase())){
      event.preventDefault();void drawingHistoryStep(event.key.toLowerCase()==="y"||event.shiftKey);
    }
  });
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  webpSupported = probe.toDataURL("image/webp").startsWith("data:image/webp");
  tab.disabled = false;
  updateControls();
  return { openTab, openFile, leave, currentFile, saveAs, print, previewRoom, encodePrintPng, setZoom,
    fileName: () => source?.file.name || "New Image", percent: () => zoom };
})();
