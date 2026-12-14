const officeImageRoom = (() => {
  "use strict";

  const room = byId("image-room");
  const openButton = byId("image-room-open");
  const workspace = byId("image-room-workspace");
  const page = byId("image-room-page");
  const canvas = byId("image-room-canvas");
  const overlay = byId("image-room-overlay");
  const message = byId("image-room-status");
  const fileInput = byId("image-room-files");
  const addButton = byId("image-room-add");
  const currentButton = byId("image-room-current");
  const selectButton = byId("image-room-select");
  const imagesMenu = byId("image-room-images");
  const replaceButton = byId("image-room-replace");
  const removeButton = byId("image-room-remove");
  const previewButton = byId("image-room-preview");
  const closeButton = byId("image-room-close");
  const pageWidth = canvas.width;
  const pageHeight = canvas.height;
  const paperSize = [297, 210];
  const maxImages = 30;
  const images = [];
  const context = canvas.getContext("2d", { alpha: false });
  let activeImage;
  let selecting = false;
  let selection;
  let gesture;
  let replacing;
  let busy = false;
  let nextId = 1;
  let drawPending = false;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function status(text, error = false) {
    message.textContent = text;
    message.toggleAttribute("data-error", error);
  }

  function updateControls() {
    addButton.disabled = busy || images.length >= maxImages;
    currentButton.disabled = addButton.disabled || !officeImage.currentFile();
    selectButton.disabled = busy;
    imagesMenu.disabled = busy || !images.length;
    imagesMenu.value = activeImage ? String(activeImage.id) : "";
    replaceButton.disabled = removeButton.disabled = busy || !activeImage;
    previewButton.disabled = busy || !images.length || (selection && !images.some(image => intersects(image, selection)));
    previewButton.textContent = selection ? "Preview Selection" : "Print Preview";
    closeButton.disabled = busy;
    room.toggleAttribute("data-selecting", selecting);
    selectButton.setAttribute("aria-pressed", String(selecting));
    byId("image-room-empty").hidden = Boolean(images.length);
  }

  function defaultStatus() {
    if (selection) {
      status(previewButton.disabled ? "The rectangle contains no images. Draw another rectangle."
        : "The selected rectangle is ready to preview.");
    } else if (selecting) {
      status("Drag a rectangle around the part you want to print.");
    } else if (activeImage) {
      status(activeImage.name + " selected. Drag to move or use the corner to resize.");
    } else if (images.length) {
      status("Drag an image to move it, or use Rectangle Select to print part of the page.");
    } else status("A4 landscape · 297 × 210 mm");
  }

  function drawImages(target) {
    for (const { picture, x, y, width, height } of images) {
      target.drawImage(picture.drawable, x, y, width, height);
    }
  }

  function updateOverlay() {
    const bounds = selecting ? selection : activeImage;
    overlay.hidden = !bounds;
    if (!bounds) return;
    overlay.toggleAttribute("data-area", selecting);
    overlay.style.left = bounds.x / pageWidth * 100 + "%";
    overlay.style.top = bounds.y / pageHeight * 100 + "%";
    overlay.style.width = bounds.width / pageWidth * 100 + "%";
    overlay.style.height = bounds.height / pageHeight * 100 + "%";
  }

  function redraw() {
    updateOverlay();
    if (drawPending) return;
    drawPending = true;
    requestAnimationFrame(() => {
      drawPending = false;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, pageWidth, pageHeight);
      drawImages(context);
    });
  }

  function fitPage() {
    if (!room.open) return;
    const width = Math.min(workspace.clientWidth - 20, (workspace.clientHeight - 20) * pageWidth / pageHeight);
    page.style.width = Math.max(1, Math.floor(width)) + "px";
  }

  function setActive(image) {
    selecting = false;
    selection = undefined;
    activeImage = image;
    updateControls();
    defaultStatus();
    updateOverlay();
  }

  function updateImageMenu() {
    imagesMenu.replaceChildren(new Option("Select image", ""));
    for (const image of images) imagesMenu.add(new Option(image.name, String(image.id)));
    updateControls();
  }

  function intersects(a, b) {
    return a.x < b.x + b.width && a.x + a.width > b.x &&
      a.y < b.y + b.height && a.y + a.height > b.y;
  }

  function within(point, box) {
    return point.x >= box.x && point.x <= box.x + box.width &&
      point.y >= box.y && point.y <= box.y + box.height;
  }

  function place(image, x, y) {
    image.x = clamp(x, 0, pageWidth - image.width);
    image.y = clamp(y, 0, pageHeight - image.height);
  }

  async function addFiles(files, position) {
    if (busy || !files.length) return;
    const remaining = maxImages - images.length;
    if (!remaining) {
      status("This page already has " + maxImages + " images. Remove one to add another.", true);
      return;
    }
    busy = true;
    updateControls();
    status("Adding images…");
    let added = 0;
    let error = "";
    let lastImage;
    try {
      for (const file of files.slice(0, remaining)) {
        try {
          const picture = await openOfficePicture(file, true);
          if (!picture.width || !picture.height || picture.width * picture.height > 50_000_000) {
            picture.close();
            throw new Error("Choose an image under 50 megapixels.");
          }
          const cellWidth = pageWidth / 4;
          const cellHeight = pageHeight / 3;
          const { width, height } = fittedOfficeImage(picture, cellWidth - 24, cellHeight - 24);
          const image = { id: nextId++, picture, sourceFile: file, name: file.name, width, height, x: 0, y: 0 };
          const slot = images.length % 12;
          const offset = Math.floor(images.length / 12) * 18;
          const x = position ? position.x - width / 2 + added * 24 : (slot % 4) * cellWidth + (cellWidth - width) / 2 + offset;
          const y = position ? position.y - height / 2 + added * 24 : Math.floor(slot / 4) * cellHeight + (cellHeight - height) / 2 + offset;
          place(image, x, y);
          images.push(image);
          lastImage = image;
          added++;
        } catch (failure) {
          error = failure.message;
        }
      }
    } finally {
      busy = false;
      if (lastImage) setActive(lastImage);
      updateImageMenu();
      redraw();
      if (error || files.length > remaining) {
        status((added ? "Added " + added + ". " : "") + (error || "The page can hold up to " + maxImages + " images."), true);
      } else defaultStatus();
    }
  }

  async function replaceImage(image, file) {
    busy = true;
    updateControls();
    status("Replacing image…");
    try {
      const picture = await openOfficePicture(file, true);
      if (!picture.width || !picture.height || picture.width * picture.height > 50_000_000) {
        picture.close();
        throw new Error("Choose an image under 50 megapixels.");
      }
      const size = fittedOfficeImage(picture, image.width, image.height);
      const x = image.x + (image.width - size.width) / 2;
      const y = image.y + (image.height - size.height) / 2;
      image.picture.close();
      Object.assign(image, size, { picture, sourceFile: file, name: file.name });
      place(image, x, y);
    } catch (error) {
      busy = false;
      updateControls();
      status(error.message, true);
      return;
    }
    busy = false;
    updateImageMenu();
    redraw();
    defaultStatus();
  }

  function removeActive() {
    if (!activeImage || busy) return;
    activeImage.picture.close();
    images.splice(images.indexOf(activeImage), 1);
    setActive(undefined);
    updateImageMenu();
    redraw();
  }

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp((event.clientX - rect.left) * pageWidth / rect.width, 0, pageWidth),
      y: clamp((event.clientY - rect.top) * pageHeight / rect.height, 0, pageHeight),
    };
  }

  canvas.addEventListener("pointerdown", event => {
    if (busy || !event.isPrimary || event.button !== 0) return;
    const origin = pointerPosition(event);
    if (selecting) {
      selection = { ...origin, width: 0, height: 0 };
      gesture = { id: event.pointerId, origin };
    } else {
      const handleSize = 15 * pageWidth / canvas.getBoundingClientRect().width;
      const corner = activeImage && Math.abs(origin.x - activeImage.x - activeImage.width) <= handleSize &&
        Math.abs(origin.y - activeImage.y - activeImage.height) <= handleSize;
      const image = corner ? activeImage : images.findLast(item => within(origin, item));
      setActive(image);
      if (!image) return;
      const { x, y, width, height } = image;
      gesture = { id: event.pointerId, origin, image, corner, x, y, width, height };
    }
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    updateOverlay();
  });

  function updateGesture(event) {
    if (gesture?.id !== event.pointerId) return;
    const point = pointerPosition(event);
    const { origin, image, corner, x, y, width, height } = gesture;
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    if (!image) {
      selection = { x: Math.min(origin.x, point.x), y: Math.min(origin.y, point.y),
        width: Math.abs(dx), height: Math.abs(dy) };
    } else if (corner) {
      const change = (dx * width + dy * height) / (width ** 2 + height ** 2);
      const min = Math.min(1, 35 / Math.max(width, height));
      const scale = clamp(1 + change, min, Math.min((pageWidth - x) / width, (pageHeight - y) / height));
      image.width = width * scale;
      image.height = height * scale;
    } else place(image, x + dx, y + dy);
    redraw();
  }

  canvas.addEventListener("pointermove", updateGesture);
  canvas.addEventListener("pointerup", event => {
    updateGesture(event);
    if (gesture?.id !== event.pointerId) return;
    if (selection && (selection.width < 4 || selection.height < 4)) selection = undefined;
    gesture = undefined;
    updateOverlay();
    updateControls();
    defaultStatus();
  });
  canvas.addEventListener("pointercancel", () => {
    if (!gesture) return;
    const { image, x, y, width, height } = gesture;
    if (image) Object.assign(image, { x, y, width, height });
    else selection = undefined;
    gesture = undefined;
    updateControls();
    defaultStatus();
    redraw();
  });
  canvas.addEventListener("lostpointercapture", () => { gesture = undefined; });

  function pickImages(image) {
    replacing = image;
    fileInput.multiple = !image;
    fileInput.value = "";
    fileInput.click();
  }

  addButton.onclick = () => pickImages();
  replaceButton.onclick = () => pickImages(activeImage);
  fileInput.onchange = () => {
    const files = Array.from(fileInput.files);
    const image = replacing;
    replacing = undefined;
    fileInput.value = "";
    if (image && files[0]) void replaceImage(image, files[0]);
    else void addFiles(files);
  };
  currentButton.onclick = () => {
    const file = officeImage.currentFile();
    if (file) void addFiles([file]);
  };
  function setSelecting(enabled) {
    selecting = enabled;
    selection = undefined;
    if (enabled) activeImage = undefined;
    updateControls();
    updateOverlay();
    defaultStatus();
    if (enabled) canvas.focus({ preventScroll: true });
  }
  selectButton.onclick = () => setSelecting(!selecting);
  imagesMenu.onchange = () => setActive(images.find(image => String(image.id) === imagesMenu.value));
  removeButton.onclick = removeActive;

  async function previewPrint() {
    if (previewButton.disabled) return;
    busy = true;
    updateControls();
    status("Preparing print preview…");
    const output = document.createElement("canvas");
    try {
      [output.width, output.height] = paperSize.map(mm => Math.round(mm * 300 / 25.4));
      const bitmap = output.getContext("2d", { alpha: false });
      bitmap.scale(output.width / pageWidth, output.height / pageHeight);
      bitmap.fillStyle = "#fff";
      bitmap.fillRect(0, 0, pageWidth, pageHeight);
      if (selection) {
        const { x, y, width, height } = selection;
        const left = (pageWidth - width) / 2;
        const top = (pageHeight - height) / 2;
        bitmap.beginPath();
        bitmap.rect(left, top, width, height);
        bitmap.clip();
        bitmap.translate(left - x, top - y);
      }
      drawImages(bitmap);
      const blob = await new Promise(resolve => output.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("Could not prepare the print preview.");
      const file = new File([blob], selection ? "Image Room - Selection.png" : "Image Room - Full Page.png", { type: "image/png" });
      officeImage.previewRoom(file, output.width, output.height, paperSize, Boolean(selection));
    } catch (error) {
      status(error.message, true);
    } finally {
      output.width = output.height = 1;
      busy = false;
      updateControls();
      if (!message.hasAttribute("data-error")) defaultStatus();
    }
  }

  previewButton.onclick = () => void previewPrint();
  room.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") {
      event.preventDefault();
      event.stopPropagation();
      void previewPrint();
      return;
    }
    if (event.target !== canvas || busy) return;
    if (event.key === "Escape" && (selecting || activeImage)) {
      event.preventDefault();
      event.stopPropagation();
      setActive(undefined);
      return;
    }
    if (event.key === "Delete" && activeImage) {
      event.preventDefault();
      event.stopPropagation();
      removeActive();
      return;
    }
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (move && activeImage) {
      event.preventDefault();
      event.stopPropagation();
      const step = event.shiftKey ? 10 : 1;
      place(activeImage, activeImage.x + move[0] * step, activeImage.y + move[1] * step);
      redraw();
    }
  });
  room.addEventListener("paste", event => {
    const files = Array.from(event.clipboardData.files);
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    void addFiles(files);
  });
  workspace.addEventListener("dragover", event => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = busy ? "none" : "copy";
    page.toggleAttribute("data-drop", !busy);
  });
  workspace.addEventListener("dragleave", event => {
    if (!workspace.contains(event.relatedTarget)) page.removeAttribute("data-drop");
  });
  workspace.addEventListener("drop", event => {
    event.preventDefault();
    event.stopPropagation();
    page.removeAttribute("data-drop");
    void addFiles(Array.from(event.dataTransfer.files), pointerPosition(event));
  });

  function openRoom() {
    if (room.open) return;
    updateControls();
    defaultStatus();
    room.showModal();
    fitPage();
    redraw();
  }

  function includeCurrent(files, current) {
    if (current && !images.some(image => image.sourceFile === current) && images.length < maxImages) {
      return [current, ...files];
    }
    return files;
  }

  function openFiles(files, current) {
    openRoom();
    void addFiles(includeCurrent(files, current));
  }

  async function openSelection(current) {
    openRoom();
    await addFiles(includeCurrent([], current));
    setSelecting(true);
  }

  openButton.onclick = openRoom;
  closeButton.onclick = () => room.close();
  room.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  new ResizeObserver(fitPage).observe(workspace);
  return { openFiles, openSelection, hasImages: () => images.length > 0 };
})();
