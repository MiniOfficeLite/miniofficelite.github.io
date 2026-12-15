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
  const measureButton = byId("image-room-measure");
  const distanceOutput = byId("image-room-distance");
  const slicerButton = byId("image-room-slice");
  const finishButton = byId("image-room-slice-finish");
  const copyButton = byId("image-room-slice-copy");
  const placeButton = byId("image-room-slice-place");
  const applySliceButton = byId("image-room-slice-apply");
  const applyRectangleButton = byId("image-room-apply");
  const clearRectangleButton = byId("image-room-clear");
  const imagesMenu = byId("image-room-images");
  const replaceButton = byId("image-room-replace");
  const removeButton = byId("image-room-remove");
  const editButton = byId("image-room-edit");
  const freezeButton = byId("image-room-freeze");
  const saveButton = byId("image-room-save");
  const previewButton = byId("image-room-preview");
  const saveDialog = byId("image-room-save-dialog");
  const saveName = byId("image-room-save-name");
  const saveDestination = setupSaveDestination(saveDialog, "image-room-save", () => "Download");
  const closeButton = byId("image-room-close");
  const zoomButton = byId("image-room-zoom");
  const orientation = byId("image-room-orientation");
  const actionsButton = byId("image-room-selection-actions");
  const actionsMenu = byId("image-room-selection-menu");
  const landscapeCanvas = [canvas.width, canvas.height];
  const landscapePaper = [297, 210];
  const printDensity = 300;
  const toPrintPixels = mm => Math.round(mm * printDensity / 25.4);
  let [pageWidth, pageHeight] = landscapeCanvas;
  let paperSize = landscapePaper;
  let printPixels = paperSize.map(toPrintPixels);
  const mmFormat = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const maxImages = 30;
  const images = [];
  const context = canvas.getContext("2d", { alpha: false });
  let activeImage;
  let tool = "move";
  let selection;
  let frozenRectangle;
  let frozenPage;
  let fileToSave;
  let measurement;
  let slice;
  let copiedSelection;
  let draftCopy;
  let movingCopy;
  let menuSelection;
  let gesture;
  let replacing;
  let busy = false;
  let nextId = 1;
  let drawPending = false;
  let zoom = 1;
  const touches = new Map();
  let touchStart;
  let pinch;
  let touchNavigation = false;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function status(text, error = false) {
    message.textContent = text;
    message.toggleAttribute("data-error", error);
  }

  function hasDraftRectangle() {
    return Boolean(selection && selection !== frozenRectangle?.bounds);
  }

  function draftPrintBounds() {
    if (hasDraftRectangle() && selection.width >= 4 && selection.height >= 4 &&
        images.some(image => intersects(image, selection))) return selection;
  }

  function canPrepareSnapshot() {
    return !busy && !gesture && !draftCopy &&
      (hasDraftRectangle() ? Boolean(draftPrintBounds()) : Boolean(frozenRectangle || images.length));
  }

  function updateControls() {
    const blocked = Boolean(busy || frozenPage);
    addButton.disabled = blocked || images.length + Number(Boolean(draftCopy)) >= maxImages;
    currentButton.disabled = addButton.disabled || !officeImage.currentFile();
    selectButton.disabled = measureButton.disabled = slicerButton.disabled = blocked;
    imagesMenu.disabled = blocked || (!images.length && !draftCopy);
    imagesMenu.value = activeImage ? String(activeImage.id) : "";
    replaceButton.disabled = blocked || !activeImage || Boolean(activeImage.copyKind);
    removeButton.disabled = blocked || !activeImage;
    finishButton.hidden = Boolean(frozenPage) || tool !== "slice" || Boolean(slice?.closed);
    finishButton.disabled = blocked || !sliceBounds();
    const area = frozenPage ? undefined : selectedArea();
    copyButton.hidden = !area;
    copyButton.disabled = !canCopyArea(area);
    copyButton.textContent = tool === "rectangle" ? "Copy Rectangle" : "Copy Slice";
    placeButton.hidden = !copiedSelection;
    placeButton.disabled = addButton.disabled || Boolean(draftCopy);
    actionsButton.hidden = Boolean(frozenPage) || (!area && !activeImage?.copyKind && !movingCopy);
    actionsButton.disabled = blocked;
    applySliceButton.hidden = Boolean(frozenPage) || !activeImage?.copyKind || Boolean(draftCopy);
    applySliceButton.disabled = blocked;
    const copyLabel = activeImage?.copyKind === "rectangle" ? "Copy" : "Slice";
    applySliceButton.textContent = (activeImage?.locked ? "Unlock " : "Apply ") + copyLabel;
    applyRectangleButton.hidden = Boolean(frozenPage) || tool !== "rectangle";
    applyRectangleButton.disabled = blocked || Boolean(draftCopy) || !draftPrintBounds();
    clearRectangleButton.hidden = Boolean(frozenPage) || (!selection && !frozenRectangle);
    clearRectangleButton.disabled = blocked;
    const canSave = frozenPage || canPrepareSnapshot();
    editButton.disabled = busy || !frozenPage;
    freezeButton.disabled = blocked || !canSave;
    freezeButton.textContent = frozenPage ? "Frozen" : "Freeze";
    freezeButton.setAttribute("aria-pressed", String(Boolean(frozenPage)));
    saveButton.disabled = busy || !canSave;
    previewButton.disabled = busy || (!frozenPage && (!canSave || hasDraftRectangle()));
    const previewSelection = frozenPage ? frozenPage.selection : frozenRectangle || hasDraftRectangle();
    previewButton.textContent = previewSelection ? "Preview Selection" : "Print Preview";
    closeButton.disabled = busy;
    orientation.disabled = blocked;
    room.toggleAttribute("data-tool", !frozenPage && tool !== "move");
    for (const [button, mode] of [[selectButton, "rectangle"], [measureButton, "measure"],
      [slicerButton, "slice"], [placeButton, "place"]]) {
      button.setAttribute("aria-pressed", String(tool === mode));
    }
  }

  function defaultStatus() {
    if (frozenPage) {
      status((frozenPage.selection ? "Selection" : "Page") + " frozen. Save as PNG, open Print Preview, or choose Edit to make changes.");
    } else if (tool === "place") {
      status("Click to place the copy, or hold and drag it into position.");
    } else if (tool === "slice") {
      status(slice?.closed ? "Hold and drag inside the outline to make a copy, or use Copy Slice."
        : "Click around the area to copy. Close at the green dot or use Finish Slice.");
    } else if (tool === "measure") {
      status(measurement ? "Distance " + distanceText() + " at A4 print size."
        : "Drag between two points to see the distance in millimetres at A4 print size.");
    } else if (tool === "rectangle") {
      status(hasDraftRectangle()
        ? applyRectangleButton.disabled ? "Draw a rectangle that includes part of a picture." : "Hold and drag inside the rectangle to make a copy, or apply it for printing."
        : frozenRectangle ? "Rectangle applied. Click Preview Selection to check what will print."
        : "Drag a rectangle around the part you want to print.");
    } else if (activeImage) {
      status(activeImage.name + (activeImage.locked ? " is locked. Use " + applySliceButton.textContent + " to move it."
        : activeImage.copyKind ? " placed. Drag to move or right-click for actions."
        : " selected. Drag to move or use the corner to resize."));
    } else if (frozenRectangle) {
      status("Rectangle applied. Click Preview Selection to check what will print.");
    } else if (images.length) {
      status("Drag a picture to move it, or use Rectangle Select to print part of the page.");
    } else status("Add or drop images to start. A4 " + orientation.value + " · " + paperSize.join(" × ") + " mm.");
  }

  function drawImages(target) {
    for (const { picture, x, y, width, height } of images) {
      target.drawImage(picture.drawable, x, y, width, height);
    }
  }

  function distanceText() {
    const { start, end } = measurement;
    const dx = (end.x - start.x) * paperSize[0] / pageWidth;
    const dy = (end.y - start.y) * paperSize[1] / pageHeight;
    return mmFormat.format(Math.hypot(dx, dy)) + " mm";
  }

  function updateOverlay() {
    const area = tool === "rectangle" && !draftCopy;
    const bounds = area ? selection : draftCopy || (tool === "move" || tool === "place" ? activeImage : undefined);
    overlay.hidden = Boolean(frozenPage) || !bounds;
    if (bounds && !frozenPage) {
      overlay.toggleAttribute("data-area", area);
      overlay.toggleAttribute("data-frozen", area && bounds === frozenRectangle?.bounds);
      overlay.toggleAttribute("data-locked", Boolean(!area && activeImage?.locked));
      overlay.style.left = bounds.x / pageWidth * 100 + "%";
      overlay.style.top = bounds.y / pageHeight * 100 + "%";
      overlay.style.width = bounds.width / pageWidth * 100 + "%";
      overlay.style.height = bounds.height / pageHeight * 100 + "%";
    }
    const showDistance = !frozenPage && tool === "measure" && measurement;
    distanceOutput.hidden = !showDistance;
    if (showDistance) {
      const { start, end } = measurement;
      const padding = Math.min(pageWidth / 2, 45 * pageWidth / Math.max(canvas.clientWidth, 1));
      const x = clamp((start.x + end.x) / 2, padding, pageWidth - padding);
      const y = (start.y + end.y) / 2;
      distanceOutput.style.left = x / pageWidth * 100 + "%";
      distanceOutput.style.top = y / pageHeight * 100 + "%";
      distanceOutput.toggleAttribute("data-below", y / pageHeight * canvas.clientHeight < 32);
      distanceOutput.textContent = distanceText();
    }
  }

  function tracePath(target, points, close = false) {
    target.beginPath();
    target.moveTo(points[0].x, points[0].y);
    for (const point of points.slice(1)) target.lineTo(point.x, point.y);
    if (close) target.closePath();
  }

  function drawGuides() {
    const slicing = tool === "slice" && slice;
    const measuring = tool === "measure" && measurement;
    if (frozenPage || (!slicing && !measuring)) return;
    const zoom = pageWidth / Math.max(canvas.clientWidth, 1);
    const points = slicing ? slice.points : [measurement.start, measurement.end];
    context.save();
    tracePath(context, points, Boolean(slicing && slice.closed));
    context.strokeStyle = "#fff";
    context.lineWidth = 4 * zoom;
    context.stroke();
    context.strokeStyle = slicing ? "#b11b2d" : "#14674b";
    context.lineWidth = 2 * zoom;
    if (slicing) context.setLineDash([5 * zoom, 4 * zoom]);
    context.stroke();
    context.setLineDash([]);
    points.forEach((point, index) => {
      const green = !slicing || index === 0 || (slice.closed && index === points.length - 1);
      context.beginPath();
      context.arc(point.x, point.y, (green ? 5 : 4) * zoom, 0, Math.PI * 2);
      context.fillStyle = green ? "#13824a" : "#c51f38";
      context.fill();
      context.lineWidth = 1.5 * zoom;
      context.strokeStyle = "#fff";
      context.stroke();
    });
    context.restore();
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
      if (draftCopy) {
        const { picture, x, y, width, height } = draftCopy;
        context.drawImage(picture.drawable, x, y, width, height);
      }
      drawGuides();
    });
  }

  function fitPage() {
    if (!room.open) return;
    const fitWidth = Math.min(workspace.offsetWidth - 20, (workspace.offsetHeight - 20) * pageWidth / pageHeight);
    page.style.width = Math.max(1, Math.floor(fitWidth * zoom)) + "px";
    redraw();
  }

  function workspaceCenter() {
    const rect = workspace.getBoundingClientRect();
    return { clientX: rect.left + workspace.clientWidth / 2, clientY: rect.top + workspace.clientHeight / 2 };
  }

  function zoomAt(next, point, anchor = pointerPosition(point)) {
    zoom = clamp(next, 0.5, 6);
    fitPage();
    const rect = canvas.getBoundingClientRect();
    workspace.scrollLeft += rect.left + anchor.x * rect.width / pageWidth - point.clientX;
    workspace.scrollTop += rect.top + anchor.y * rect.height / pageHeight - point.clientY;
    zoomButton.textContent = "Zoom " + Math.round(zoom * 100) + "%";
  }

  function resetZoom() {
    zoomAt(1, workspaceCenter(), { x: pageWidth / 2, y: pageHeight / 2 });
  }

  function fitLayout(items, width, height) {
    if (!items.length) return;
    const left = Math.min(...items.map(item => item.x));
    const top = Math.min(...items.map(item => item.y));
    const contentWidth = Math.max(...items.map(item => item.x + item.width)) - left;
    const contentHeight = Math.max(...items.map(item => item.y + item.height)) - top;
    const scale = Math.min(1, width / contentWidth, height / contentHeight);
    const across = contentWidth < pageWidth ? clamp(left / (pageWidth - contentWidth), 0, 1) : 0.5;
    const down = contentHeight < pageHeight ? clamp(top / (pageHeight - contentHeight), 0, 1) : 0.5;
    const x = across * (width - contentWidth * scale);
    const y = down * (height - contentHeight * scale);
    for (const item of items) {
      item.x = x + (item.x - left) * scale;
      item.y = y + (item.y - top) * scale;
      item.width *= scale;
      item.height *= scale;
    }
  }

  orientation.onchange = () => {
    if (orientation.disabled) return;
    if (gesture) cancelGesture({ pointerId: gesture.id });
    const portrait = orientation.value === "portrait";
    const [width, height] = portrait ? [...landscapeCanvas].reverse() : landscapeCanvas;
    const rectangle = selection || frozenRectangle?.bounds;
    fitLayout(rectangle ? [...images, rectangle] : images, width, height);
    pageWidth = canvas.width = width;
    pageHeight = canvas.height = height;
    paperSize = portrait ? [...landscapePaper].reverse() : landscapePaper;
    printPixels = paperSize.map(toPrintPixels);
    page.style.aspectRatio = width + " / " + height;
    frozenRectangle = undefined;
    selection = rectangle;
    dismissActions();
    setTool(rectangle ? "rectangle" : "move", false);
    zoomAt(zoom, workspaceCenter(), { x: width / 2, y: height / 2 });
    if (rectangle) status("A4 " + orientation.value + ". Apply Rectangle or Freeze to prepare the selection.");
    else if (images.length) status("A4 " + orientation.value + " · " + paperSize.join(" × ") + " mm.");
  };

  zoomButton.onclick = resetZoom;
  workspace.addEventListener("wheel", event => {
    if (!event.deltaY || gesture || touchNavigation) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? workspace.clientHeight : 1;
    const delta = clamp(event.deltaY * unit, -200, 200);
    zoomAt(zoom * Math.exp(-delta * 0.003), event);
  }, { passive: false });

  function setActive(image) {
    activeImage = image;
    setTool("move", false);
  }

  function updateImageMenu() {
    imagesMenu.replaceChildren(new Option("Select image", ""));
    for (const image of images) imagesMenu.add(new Option(image.name, String(image.id)));
    if (draftCopy) imagesMenu.add(new Option(draftCopy.name + " (unapplied)", String(draftCopy.id)));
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

  function selectedArea() {
    if (tool === "rectangle" && selection?.width >= 4 && selection.height >= 4) {
      return { kind: "rectangle", bounds: selection };
    }
    if (tool === "slice" && slice?.closed) return { kind: "slice", bounds: slice.bounds, points: slice.points };
  }

  function areaAt(point) {
    const area = selectedArea();
    if (!area || !within(point, area.bounds)) return;
    if (area.points) {
      tracePath(context, area.points, true);
      if (!context.isPointInPath(point.x, point.y, "evenodd")) return;
    }
    return area;
  }

  function canCopyArea(area) {
    return !busy && !frozenPage && !draftCopy && images.length < maxImages && area &&
      images.some(image => intersects(image, area.bounds));
  }

  function imageAt(point) {
    return images.findLast(item => within(point, item));
  }

  function place(image, x, y) {
    image.x = clamp(x, 0, pageWidth - image.width);
    image.y = clamp(y, 0, pageHeight - image.height);
  }

  async function addFiles(files, position) {
    if (busy || !files.length) return;
    if (frozenPage) {
      status("Choose Edit before adding images.", true);
      return;
    }
    const remaining = maxImages - images.length - Number(Boolean(draftCopy));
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
    if (busy || frozenPage) return;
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
    if (!activeImage || busy || frozenPage) return;
    activeImage.picture.close();
    if (activeImage === draftCopy) draftCopy = undefined;
    else images.splice(images.indexOf(activeImage), 1);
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
    if (busy || frozenPage || !event.isPrimary || event.button !== 0) return;
    const origin = pointerPosition(event);
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    const area = areaAt(origin);
    if (canCopyArea(area)) {
      const threshold = 4 * pageWidth / canvas.getBoundingClientRect().width;
      gesture = { id: event.pointerId, origin, area, threshold };
      canvas.setPointerCapture(event.pointerId);
      return;
    }
    if (tool === "slice") {
      if (event.pointerType === "touch") {
        gesture = { id: event.pointerId, origin, slicePoint: true };
        canvas.setPointerCapture(event.pointerId);
      } else addSlicePoint(origin);
      return;
    }
    if (tool === "place") {
      const placement = beginPlacement(origin);
      if (!placement) return;
      const { image, restorePosition } = placement;
      gesture = { id: event.pointerId, origin, image, x: image.x, y: image.y,
        width: image.width, height: image.height, restorePosition };
    } else if (tool === "rectangle") {
      selection = { ...origin, width: 0, height: 0 };
      gesture = { id: event.pointerId, origin };
    } else if (tool === "measure") {
      measurement = { start: origin, end: origin };
      gesture = { id: event.pointerId, origin, measure: true };
    } else {
      const handleSize = 15 * pageWidth / canvas.getBoundingClientRect().width;
      const corner = activeImage && !activeImage.locked &&
        Math.abs(origin.x - activeImage.x - activeImage.width) <= handleSize &&
        Math.abs(origin.y - activeImage.y - activeImage.height) <= handleSize;
      const image = corner ? activeImage : imageAt(origin);
      activeImage = image;
      if (!image || image.locked) {
        setActive(image);
        return;
      }
      const { x, y, width, height } = image;
      gesture = { id: event.pointerId, origin, image, corner, x, y, width, height };
    }
    canvas.setPointerCapture(event.pointerId);
    redraw();
  });

  function updateGesture(event) {
    if (gesture?.id !== event.pointerId || gesture.slicePoint) return;
    const point = pointerPosition(event);
    const { id, origin, area, threshold } = gesture;
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    if (area) {
      if (Math.hypot(dx, dy) < threshold) return;
      copiedSelection = captureSelection(area);
      const bounds = area.bounds;
      const image = startNewCopy({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 });
      gesture = { id, origin, image, x: image.x, y: image.y, width: image.width, height: image.height };
    }
    const { image, corner, x, y, width, height, measure } = gesture;
    if (measure) {
      if (event.shiftKey) {
        if (Math.abs(dx) >= Math.abs(dy)) point.y = origin.y;
        else point.x = origin.x;
      }
      measurement.end = point;
    } else if (!image) {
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
    if (gesture?.id !== event.pointerId) return;
    if (gesture.slicePoint) {
      const point = gesture.origin;
      gesture = undefined;
      addSlicePoint(point);
      return;
    }
    updateGesture(event);
    if (selection && (selection.width < 4 || selection.height < 4)) selection = frozenRectangle?.bounds;
    gesture = undefined;
    finishPlacement();
  });

  function cancelGesture(event) {
    if (gesture?.id !== event.pointerId) return;
    const { image, x, y, width, height, measure, area, slicePoint, restorePosition } = gesture;
    gesture = undefined;
    if (draftCopy) {
      draftCopy = activeImage = undefined;
      setTool("place", false);
      return;
    }
    if (image) {
      Object.assign(image, restorePosition || { x, y, width, height });
      if (restorePosition) activeImage = undefined;
    } else if (measure) measurement = undefined;
    else if (!area && !slicePoint) selection = frozenRectangle?.bounds;
    updateControls();
    defaultStatus();
    redraw();
  }

  canvas.addEventListener("pointercancel", cancelGesture);
  canvas.addEventListener("lostpointercapture", cancelGesture);

  function touchGeometry() {
    const [first, second] = touches.values();
    const center = { clientX: (first.clientX + second.clientX) / 2, clientY: (first.clientY + second.clientY) / 2 };
    const distance = Math.max(1, Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY));
    return { center, distance };
  }

  function beginPinch() {
    const { center, distance } = touchGeometry();
    pinch = { anchor: pointerPosition(center), distance, zoom };
  }

  function restoreBeforePinch() {
    cancelGesture({ pointerId: touchStart.id });
    // The first finger may have started an edit before the second finger arrived.
    ({ tool, activeImage, selection, measurement, slice, copiedSelection, movingCopy } = touchStart);
    dismissActions();
    updateControls();
    redraw();
    defaultStatus();
  }

  workspace.addEventListener("pointerdown", event => {
    if (event.pointerType !== "touch") return;
    if (!touches.size) {
      touchStart = { id: event.pointerId, tool, activeImage, selection, measurement, slice, copiedSelection, movingCopy };
    }
    touches.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
    if (touches.size === 1 && !touchNavigation) {
      if (event.target !== canvas) workspace.setPointerCapture(event.pointerId);
      return;
    }
    if (!touchNavigation) {
      touchNavigation = true;
      restoreBeforePinch();
    }
    if (touches.size === 2) beginPinch();
    workspace.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  }, true);

  workspace.addEventListener("pointermove", event => {
    if (!touches.has(event.pointerId)) return;
    touches.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
    if (!touchNavigation) return;
    if (pinch && touches.size === 2) {
      const { center, distance } = touchGeometry();
      zoomAt(pinch.zoom * distance / pinch.distance, center, pinch.anchor);
    }
    event.preventDefault();
    event.stopPropagation();
  }, true);

  function endTouch(event) {
    if (!touches.delete(event.pointerId)) return;
    if (!touchNavigation) {
      touchStart = undefined;
      return;
    }
    if (touches.size === 2) beginPinch();
    else pinch = undefined;
    if (!touches.size) {
      touchNavigation = false;
      touchStart = undefined;
    }
    // A remaining finger after a pinch must lift before it can edit again.
    event.preventDefault();
    event.stopPropagation();
  }

  workspace.addEventListener("pointerup", endTouch, true);
  workspace.addEventListener("pointercancel", endTouch, true);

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
  function setTool(next, focus = true) {
    if (frozenPage) return;
    if (tool !== next) {
      gesture = undefined;
      if (tool === "rectangle") selection = frozenRectangle?.bounds;
      if (tool === "slice") slice = undefined;
      if (tool === "measure") measurement = undefined;
      if (next !== "place") movingCopy = undefined;
      if (next !== "move") activeImage = undefined;
      tool = next;
    }
    updateControls();
    redraw();
    defaultStatus();
    if (focus && next !== "move") canvas.focus({ preventScroll: true });
  }

  selectButton.onclick = () => setTool(tool === "rectangle" ? "move" : "rectangle");
  measureButton.onclick = () => setTool(tool === "measure" ? "move" : "measure");
  slicerButton.onclick = () => setTool(tool === "slice" ? "move" : "slice");
  placeButton.onclick = () => setTool(tool === "place" ? "move" : "place");
  imagesMenu.onchange = () => {
    const chosen = String(draftCopy?.id) === imagesMenu.value ? draftCopy :
      images.find(image => String(image.id) === imagesMenu.value);
    setActive(chosen);
  };
  removeButton.onclick = removeActive;

  function sliceBounds() {
    const points = slice?.points;
    if (!points || points.length < 3) return;
    let x = pageWidth, y = pageHeight, right = 0, bottom = 0, area = 0;
    for (const [index, point] of points.entries()) {
      x = Math.min(x, point.x);
      y = Math.min(y, point.y);
      right = Math.max(right, point.x);
      bottom = Math.max(bottom, point.y);
      const next = points[(index + 1) % points.length];
      area += point.x * next.y - next.x * point.y;
    }
    if (Math.abs(area) >= 8 && right - x >= 4 && bottom - y >= 4) {
      return { x, y, width: right - x, height: bottom - y };
    }
  }

  function addSlicePoint(point) {
    if (!slice || slice.closed) slice = { points: [] };
    const first = slice.points[0];
    const radius = 12 * pageWidth / Math.max(canvas.clientWidth, 1);
    if (slice.points.length >= 3 && Math.hypot(point.x - first.x, point.y - first.y) <= radius) {
      finishSlice();
      return;
    }
    slice.points.push(point);
    updateControls();
    redraw();
  }

  function finishSlice() {
    const bounds = sliceBounds();
    if (!bounds) {
      status("Place at least three dots that enclose an area.", true);
      return;
    }
    slice.bounds = bounds;
    slice.closed = true;
    updateControls();
    if (copyButton.disabled) status(draftCopy ? "Apply or remove the previous slice first." : "The outline contains no pictures.", true);
    else defaultStatus();
    redraw();
  }

  function captureSelection({ bounds, points, kind }) {
    const { x, y, width, height } = bounds;
    const bitmap = document.createElement("canvas");
    bitmap.width = Math.ceil(width * printPixels[0] / pageWidth);
    bitmap.height = Math.ceil(height * printPixels[1] / pageHeight);
    const drawing = bitmap.getContext("2d");
    drawing.scale(bitmap.width / width, bitmap.height / height);
    drawing.translate(-x, -y);
    if (points) {
      tracePath(drawing, points, true);
      drawing.clip("evenodd");
    }
    drawImages(drawing);
    return { kind, width, height, picture: { drawable: bitmap, close() {} } };
  }

  function copySelection(area) {
    if (!canCopyArea(area)) return;
    copiedSelection = captureSelection(area);
    movingCopy = undefined;
    setTool("place");
  }

  function startNewCopy(point) {
    const { kind, width, height, picture } = copiedSelection;
    const name = kind === "slice" ? "Copied Slice" : "Copied Rectangle";
    const scale = Math.min(1, pageWidth / width, pageHeight / height);
    const image = { id: nextId++, name, copyKind: kind, width: width * scale, height: height * scale, picture };
    place(image, point.x - image.width / 2, point.y - image.height / 2);
    draftCopy = activeImage = image;
    return image;
  }

  function beginPlacement(point) {
    if (movingCopy) {
      const image = movingCopy;
      const restorePosition = { x: image.x, y: image.y };
      place(image, point.x - image.width / 2, point.y - image.height / 2);
      activeImage = image;
      return { image, restorePosition };
    }
    if (copiedSelection && !addButton.disabled) return { image: startNewCopy(point) };
  }

  function finishPlacement() {
    if (draftCopy) {
      images.push(draftCopy);
      draftCopy = undefined;
      setActive(activeImage);
      updateImageMenu();
      return;
    }
    if (movingCopy && activeImage === movingCopy) setActive(activeImage);
    else {
      updateControls();
      defaultStatus();
      redraw();
    }
  }

  function toggleCopyLock() {
    if (busy || !activeImage?.copyKind || draftCopy) return;
    activeImage.locked = !activeImage.locked;
    updateControls();
    defaultStatus();
    redraw();
  }

  finishButton.onclick = finishSlice;
  copyButton.onclick = () => copySelection(selectedArea());
  applySliceButton.onclick = toggleCopyLock;

  async function rasterPrint(bounds) {
    const output = document.createElement("canvas");
    const [width, height] = printPixels;
    try {
      output.width = width;
      output.height = height;
      const bitmap = output.getContext("2d", { alpha: false });
      bitmap.scale(width / pageWidth, height / pageHeight);
      bitmap.fillStyle = "#fff";
      bitmap.fillRect(0, 0, pageWidth, pageHeight);
      if (bounds) {
        const left = (pageWidth - bounds.width) / 2;
        const top = (pageHeight - bounds.height) / 2;
        bitmap.beginPath();
        bitmap.rect(left, top, bounds.width, bounds.height);
        bitmap.clip();
        bitmap.translate(left - bounds.x, top - bounds.y);
      }
      drawImages(bitmap);
      const blob = await officeImage.encodePrintPng(output, printDensity);
      return new File([blob], bounds ? "Image Room - Selection.png" : "Image Room - Full Page.png", { type: "image/png" });
    } finally {
      output.width = output.height = 1;
    }
  }

  async function prepare(text, work) {
    busy = true;
    updateControls();
    status(text);
    try {
      await work();
    } catch (error) {
      status(error.message, true);
    } finally {
      busy = false;
      updateControls();
      redraw();
      if (!message.hasAttribute("data-error")) defaultStatus();
    }
  }

  applyRectangleButton.onclick = () => {
    if (applyRectangleButton.disabled) return;
    const bounds = selection;
    void prepare("Freezing the selected rectangle…", async () => {
      frozenRectangle = { bounds, file: await rasterPrint(bounds) };
    });
  };
  clearRectangleButton.onclick = () => {
    selection = frozenRectangle = undefined;
    updateControls();
    defaultStatus();
    redraw();
  };

  function dismissActions(restoreFocus = false) {
    const trigger = menuSelection?.trigger;
    menuSelection = undefined;
    actionsMenu.hidden = true;
    actionsButton.setAttribute("aria-expanded", "false");
    if (restoreFocus) (trigger?.hidden ? canvas : trigger)?.focus({ preventScroll: true });
  }

  function openSelectionActions(trigger, x, y, point) {
    if (busy || frozenPage || gesture) return false;
    const area = point ? areaAt(point) : selectedArea();
    const hit = point ? imageAt(point) : activeImage;
    const image = area ? null : movingCopy || (hit?.copyKind ? hit : null);
    const canPlace = Boolean(point && tool === "place" && (movingCopy || (copiedSelection && !addButton.disabled)));
    if (!area && !image && !canPlace) return false;
    const actions = {
      copy: canCopyArea(area),
      move: image && !movingCopy,
      place: canPlace,
      delete: area || image,
    };
    for (const button of actionsMenu.querySelectorAll("button")) {
      button.hidden = !actions[button.dataset.selectionAction];
      if (button.dataset.selectionAction === "move") button.textContent = image?.locked ? "Unlock and Move" : "Move";
    }
    menuSelection = { area, image, point, trigger };
    actionsMenu.hidden = false;
    actionsMenu.style.left = clamp(x, 8, innerWidth - actionsMenu.offsetWidth - 8) + "px";
    actionsMenu.style.top = clamp(y, 8, innerHeight - actionsMenu.offsetHeight - 8) + "px";
    actionsButton.setAttribute("aria-expanded", "true");
    actionsMenu.querySelector("button:not([hidden])")?.focus({ preventScroll: true });
    return true;
  }

  function deleteOutline(area) {
    if (area.kind === "slice") slice = undefined;
    else {
      if (area.bounds === frozenRectangle?.bounds) frozenRectangle = undefined;
      selection = frozenRectangle?.bounds;
    }
    updateControls();
    defaultStatus();
    redraw();
  }

  actionsButton.onclick = () => {
    if (!actionsMenu.hidden) {
      dismissActions(true);
      return;
    }
    const button = actionsButton.getBoundingClientRect();
    openSelectionActions(actionsButton, button.left, button.bottom + 4);
  };

  canvas.addEventListener("contextmenu", event => {
    if (openSelectionActions(canvas, event.clientX, event.clientY, pointerPosition(event))) event.preventDefault();
  });

  actionsMenu.addEventListener("click", event => {
    const action = event.target.closest("button")?.dataset.selectionAction;
    if (!action || !menuSelection || busy) return;
    const { area, image, point } = menuSelection;
    dismissActions();
    if (action === "copy") copySelection(area);
    else if (action === "move" && image) {
      image.locked = false;
      movingCopy = image;
      setTool("place");
    } else if (action === "place" && beginPlacement(point)) finishPlacement();
    else if (action === "delete") {
      if (image) {
        setActive(image);
        removeActive();
      } else if (area) deleteOutline(area);
    }
    canvas.focus({ preventScroll: true });
  });

  room.addEventListener("pointerdown", event => {
    if (!actionsMenu.hidden && !actionsMenu.contains(event.target) && event.target !== actionsButton) dismissActions();
  }, true);
  room.addEventListener("close", () => {
    dismissActions();
    touches.clear();
    touchStart = pinch = undefined;
    touchNavigation = false;
  });

  async function roomSnapshot() {
    if (frozenPage) return frozenPage;
    const bounds = draftPrintBounds();
    if (bounds) return { file: await rasterPrint(bounds), selection: true };
    if (frozenRectangle) return { file: frozenRectangle.file, selection: true };
    return { file: await rasterPrint(), selection: false };
  }

  editButton.onclick = () => {
    if (editButton.disabled) return;
    frozenPage = undefined;
    updateControls();
    redraw();
    defaultStatus();
    canvas.focus({ preventScroll: true });
  };

  freezeButton.onclick = () => {
    if (freezeButton.disabled || !canPrepareSnapshot()) return;
    dismissActions();
    void prepare("Freezing the layout…", async () => {
      frozenPage = await roomSnapshot();
    });
  };

  function saveRoom() {
    if (saveButton.disabled || saveDialog.open || (!frozenPage && !canPrepareSnapshot())) return;
    void prepare("Preparing the PNG…", async () => {
      const { file } = await roomSnapshot();
      fileToSave = file;
      saveName.value = file.name;
      saveName.setCustomValidity("");
      saveDestination.reset();
      saveDialog.showModal();
      saveName.focus();
      saveName.setSelectionRange(0, saveName.value.lastIndexOf("."));
    });
  }

  saveButton.onclick = saveRoom;
  byId("image-room-save-cancel").onclick = () => saveDialog.close();
  saveName.oninput = () => saveName.setCustomValidity("");
  saveDialog.addEventListener("close", () => { fileToSave = undefined; });
  byId("image-room-save-form").addEventListener("submit", async event => {
    event.preventDefault();
    const file = fileToSave;
    if (!file) return;
    const name = cleanOfficeFilename(saveName.value.replace(/\.png$/i, "") + ".png", ".png");
    if (!name) {
      saveName.setCustomValidity("Enter a valid file name.");
      saveName.reportValidity();
      return;
    }
    const stored = await saveDestination.save(name, "image/png", ".png", "PNG image", () => file);
    if (stored) {
      saveDialog.close();
      status((stored.downloaded ? "Downloaded " : "Saved ") + stored.name + ".");
    }
  });

  function previewPrint() {
    if (previewButton.disabled || (!frozenPage && !canPrepareSnapshot())) return;
    return prepare("Preparing print preview…", async () => {
      const { file, selection } = await roomSnapshot();
      officeImage.previewRoom(file, ...printPixels, paperSize, selection);
    });
  }

  previewButton.onclick = () => void previewPrint();

  room.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") {
      event.preventDefault();
      event.stopPropagation();
      void previewPrint();
      return;
    }
    if (event.key === "Escape" && !actionsMenu.hidden) {
      event.preventDefault();
      event.stopPropagation();
      dismissActions(true);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      event.stopPropagation();
      saveRoom();
      return;
    }
    if (event.target !== canvas || busy) return;
    if (!event.ctrlKey && !event.metaKey && !event.altKey && ["+", "=", "-", "0"].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "0") resetZoom();
      else zoomAt(zoom * (event.key === "-" ? 1 / 1.25 : 1.25), workspaceCenter());
      return;
    }
    if (frozenPage) return;
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      const bounds = canvas.getBoundingClientRect();
      if (openSelectionActions(canvas, bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)) event.preventDefault();
      return;
    }
    if (event.key === "Escape" && (tool !== "move" || activeImage)) {
      event.preventDefault();
      event.stopPropagation();
      setActive(undefined);
      return;
    }
    if (event.key === "Delete") {
      const area = selectedArea();
      if (!activeImage && !area) return;
      event.preventDefault();
      event.stopPropagation();
      if (activeImage) removeActive();
      else deleteOutline(area);
      return;
    }
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (move && activeImage && !activeImage.locked) {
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
    event.dataTransfer.dropEffect = busy || frozenPage ? "none" : "copy";
    page.toggleAttribute("data-drop", !busy && !frozenPage);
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

  async function openWithTool(current, mode) {
    openRoom();
    if (frozenPage) return;
    await addFiles(includeCurrent([], current));
    setTool(mode);
  }

  const openSelection = current => openWithTool(current, "rectangle");
  const openSlice = current => openWithTool(current, "slice");

  openButton.onclick = openRoom;
  closeButton.onclick = () => room.close();
  room.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  new ResizeObserver(fitPage).observe(workspace);
  return { openFiles, openSelection, openSlice, hasImages: () => images.length > 0 || Boolean(draftCopy) };
})();
