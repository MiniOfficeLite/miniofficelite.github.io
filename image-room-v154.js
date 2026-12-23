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
  const undoButton = byId("image-room-undo");
  const redoButton = byId("image-room-redo");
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
  let drawings=[],drawingPreview;
  const undoHistory = [];
  const redoHistory = [];
  const retainedPictures = new Set();
  const historyLimit = 50;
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

  // Snapshots share decoded pictures; geometry and selections are independent.
  // Removed/replaced pictures remain alive only while a history entry uses them.
  function roomState() {
    const bounds = frozenRectangle?.bounds ? { ...frozenRectangle.bounds } : undefined;
    return {
      images: images.map(image => ({ ...image })),
      drawings:[...drawings],
      draftCopy: draftCopy ? { ...draftCopy } : undefined,
      activeId: activeImage?.id,
      movingId: movingCopy?.id,
      portrait: pageWidth < pageHeight,
      tool,
      selection: selection === frozenRectangle?.bounds ? bounds : selection ? { ...selection } : undefined,
      frozenRectangle: frozenRectangle ? { ...frozenRectangle, bounds } : undefined,
      frozenPage,
      measurement: measurement ? { start: { ...measurement.start }, end: { ...measurement.end } } : undefined,
      slice: slice ? { ...slice, points: slice.points.map(point => ({ ...point })),
        bounds: slice.bounds ? { ...slice.bounds } : undefined } : undefined,
      copiedSelection
    };
  }

  function pictureSet(state) {
    return [state?.images, [state?.draftCopy, state?.copiedSelection]].flat()
      .map(image => image?.picture).filter(Boolean);
  }

  function releaseUnusedPictures() {
    const referenceStates = [roomState(), gesture?.before, touchStart?.snapshot, ...undoHistory, ...redoHistory];
    const used = new Set(referenceStates.flatMap(pictureSet));
    for (const picture of retainedPictures) {
      if (!used.has(picture)) {
        picture.close();
        retainedPictures.delete(picture);
      }
    }
  }

  function trackPicture(picture) {
    retainedPictures.add(picture);
    return picture;
  }

  function sameBounds(a,b) {
    return a === b || Boolean(a && b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);
  }

  function sameLayout(a,b) {
    const aImages = [...a.images, ...(a.draftCopy ? [a.draftCopy] : [])];
    const bImages = [...b.images, ...(b.draftCopy ? [b.draftCopy] : [])];
    return a.drawings.length===b.drawings.length && a.drawings.every((drawing,i)=>drawing===b.drawings[i]) && a.portrait === b.portrait && aImages.length === bImages.length &&
      aImages.every((image,index) => {
        const next = bImages[index];
        return image.id === next.id && image.picture === next.picture && image.locked === next.locked && sameBounds(image,next);
      }) && sameBounds(a.selection,b.selection) && a.frozenRectangle?.file === b.frozenRectangle?.file &&
      a.frozenPage === b.frozenPage && a.copiedSelection === b.copiedSelection &&
      JSON.stringify(a.slice) === JSON.stringify(b.slice);
  }

  function rememberEdit(before) {
    if (!before || sameLayout(before,roomState())) {
      updateControls();
      releaseUnusedPictures();
      return;
    }
    undoHistory.push(before);
    redoHistory.length = 0;
    // Keep ordinary geometry edits inexpensive, and bound the memory used by
    // pictures which are no longer in the current room.
    const current = new Set(pictureSet(roomState()));
    function historicalPixels() {
      const historyPictures = new Set(undoHistory.flatMap(pictureSet));
      let pixels = 0;
      for (const picture of historyPictures) {
        if (!current.has(picture)) pixels += (picture.width || picture.drawable?.width || 0) *
          (picture.height || picture.drawable?.height || 0);
      }
      return pixels;
    }
    while (undoHistory.length > historyLimit || (undoHistory.length > 1 && historicalPixels() > 80_000_000)) undoHistory.shift();
    releaseUnusedPictures();
    updateControls();
  }

  function restoreRoom(state) {
    dismissActions();
    const [width,height] = state.portrait ? [...landscapeCanvas].reverse() : landscapeCanvas;
    const dimensionsChanged = width !== pageWidth || height !== pageHeight;
    pageWidth = width;
    pageHeight = height;
    if (dimensionsChanged) {
      canvas.width = width;
      canvas.height = height;
      page.style.aspectRatio = width + " / " + height;
    }
    orientation.value = state.portrait ? "portrait" : "landscape";
    paperSize = state.portrait ? [...landscapePaper].reverse() : landscapePaper;
    printPixels = paperSize.map(toPrintPixels);
    images.splice(0, images.length, ...state.images.map(image => ({ ...image })));
    drawings=[...state.drawings];
    drawingBinding.refresh();
    draftCopy = state.draftCopy ? {...state.draftCopy} : undefined;
    activeImage = draftCopy?.id === state.activeId ? draftCopy : images.find(image => image.id === state.activeId);
    movingCopy = images.find(image => image.id === state.movingId);
    tool = state.tool;
    drawingTools.set(tool==="draw",false);
    frozenRectangle = state.frozenRectangle ? {...state.frozenRectangle,bounds:{...state.frozenRectangle.bounds}} : undefined;
    selection = state.selection === state.frozenRectangle?.bounds ? frozenRectangle?.bounds
      : state.selection ? {...state.selection} : undefined;
    frozenPage = state.frozenPage;
    measurement = state.measurement ? {start:{...state.measurement.start},end:{...state.measurement.end}} : undefined;
    slice = state.slice ? {...state.slice,points:state.slice.points.map(point=>({...point})),
      bounds:state.slice.bounds?{...state.slice.bounds}:undefined} : undefined;
    copiedSelection = state.copiedSelection;
    if (dimensionsChanged) zoomAt(zoom, workspaceCenter(), {x:width/2,y:height/2});
    updateImageMenu();
    redraw();
    defaultStatus();
  }

  function stepHistory(redo) {
    const source = redo ? redoHistory : undoHistory;
    const destination = redo ? undoHistory : redoHistory;
    if (busy || gesture || touchNavigation || !source.length) return;
    destination.push(roomState());
    restoreRoom(source.pop());
    releaseUnusedPictures();
    updateControls();
    status(redo ? "Image Room edit redone." : "Image Room edit undone.");
    canvas.focus({preventScroll:true});
  }

  undoButton.onclick = () => stepHistory(false);
  redoButton.onclick = () => stepHistory(true);

  function status(text, error = false) {
    message.textContent = text;
    message.toggleAttribute("data-error", error);
  }

  function hasDraftRectangle() {
    return Boolean(selection && selection !== frozenRectangle?.bounds);
  }

  function draftPrintBounds() {
    if (hasDraftRectangle() && selection.width >= 4 && selection.height >= 4 &&
        (images.some(image => intersects(image, selection)) || drawings.some(drawing=>intersects(officeDrawing.bounds(drawing),selection)))) return selection;
  }

  function canPrepareSnapshot() {
    return !busy && !gesture && !draftCopy &&
      (hasDraftRectangle() ? Boolean(draftPrintBounds()) : Boolean(frozenRectangle || images.length || drawings.length));
  }

  function updateControls() {
    const blocked = Boolean(busy || frozenPage);
    if ((blocked || draftCopy) && tool==="draw") { drawingBinding.clear(); tool="move"; }
    drawingTools.enable(!blocked && !draftCopy);
    room.toggleAttribute("data-drawing",drawingTools.active);
    byId("image-room-all").disabled=blocked;
    byId("image-room-clear-all").disabled=blocked||Boolean(gesture)||touchNavigation||(!images.length&&!drawings.length&&!draftCopy&&!copiedSelection);
    byId("image-room-copy").disabled=busy || (!images.length && !drawings.length);
    byId("image-room-paste").disabled=blocked;
    undoButton.disabled = busy || Boolean(gesture) || touchNavigation || !undoHistory.length;
    redoButton.disabled = busy || Boolean(gesture) || touchNavigation || !redoHistory.length;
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
    copyButton.disabled = !canCopyAreaToClipboard(area);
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
    } else if (tool === "draw") {
      status("Choose a drawing tool and drag on the page. Choose Done to move or select content.");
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
    } else if (images.length || drawings.length) {
      status("Drag a picture to move it, or use Rectangle Select to print part of the page.");
    } else status("Add or drop images to start. A4 " + orientation.value + " · " + paperSize.join(" × ") + " mm.");
  }

  function drawImages(target,preview=false) {
    for (const { picture, x, y, width, height } of images) {
      target.drawImage(picture.drawable, x, y, width, height);
    }
    for(const drawing of drawings)officeDrawing.paint(target,preview&&drawingPreview?.item===drawing?drawingPreview.replacement:drawing);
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
      drawImages(context,true);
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
    drawingBinding.refresh();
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
    const requested = orientation.value;
    if (gesture) cancelGesture({ pointerId: gesture.id });
    const before = roomState();
    orientation.value = requested;
    const portrait = orientation.value === "portrait";
    const [width, height] = portrait ? [...landscapeCanvas].reverse() : landscapeCanvas;
    const rectangle = selection || frozenRectangle?.bounds;
    fitLayout(rectangle ? [...images, rectangle] : images, width, height);
    const sx=width/pageWidth,sy=height/pageHeight;
    // A page orientation change rescales the existing points. Recalculate the frame from those points.
    drawingBinding.clear();
    const scalePoint=p=>({x:p.x*sx,y:p.y*sy});
    drawings=drawings.map(({frame,...drawing})=>{
      if(drawing.text&&frame){const scale=Math.min(sx,sy);return officeDrawing.transformDrawing({...drawing,frame},frame,{cx:frame.cx*sx,cy:frame.cy*sy,width:frame.width*scale,height:frame.height*scale,angle:frame.angle});}
      return {...drawing,points:drawing.points.map(scalePoint),...(drawing.lines?{lines:drawing.lines.map(line=>line.map(scalePoint))}:{}),width:drawing.width*Math.min(sx,sy)};
    });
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
    rememberEdit(before);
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

  function canCopyAreaToClipboard(area) {
    return !busy&&!frozenPage&&area&&(images.some(image=>intersects(image,area.bounds))||drawings.some(drawing=>intersects(officeDrawing.bounds(drawing),area.bounds)));
  }
  function canCopyArea(area) {
    return !draftCopy&&images.length<maxImages&&canCopyAreaToClipboard(area);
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
    const before = roomState();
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
          const image = { id: nextId++, picture: trackPicture(picture), sourceFile: file, name: file.name, width, height, x: 0, y: 0 };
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
      if (lastImage) {
        setActive(lastImage);
        rememberEdit(before);
      } else releaseUnusedPictures();
      updateImageMenu();
      redraw();
      if (error || files.length > remaining) {
        status((added ? "Added " + added + ". " : "") + (error || "The page can hold up to " + maxImages + " images."), true);
      } else defaultStatus();
    }
  }

  async function replaceImage(image, file) {
    if (busy || frozenPage || !images.includes(image)) return;
    const before = roomState();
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
      Object.assign(image, size, { picture: trackPicture(picture), sourceFile: file, name: file.name });
      place(image, x, y);
    } catch (error) {
      busy = false;
      updateControls();
      status(error.message, true);
      return;
    }
    busy = false;
    rememberEdit(before);
    updateImageMenu();
    redraw();
    defaultStatus();
  }

  function removeActive() {
    if (!activeImage || busy || frozenPage) return;
    const before = roomState();
    if (activeImage === draftCopy) draftCopy = undefined;
    else images.splice(images.indexOf(activeImage), 1);
    setActive(undefined);
    rememberEdit(before);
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
    const before = roomState();
    const origin = pointerPosition(event);
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    const area = areaAt(origin);
    if (canCopyArea(area)) {
      const threshold = 4 * pageWidth / canvas.getBoundingClientRect().width;
      gesture = { id: event.pointerId, origin, area, threshold, before };
      canvas.setPointerCapture(event.pointerId);
      updateControls();
      return;
    }
    if (tool === "slice") {
      if (event.pointerType === "touch") {
        gesture = { id: event.pointerId, origin, slicePoint: true, before };
        canvas.setPointerCapture(event.pointerId);
        updateControls();
      } else addSlicePoint(origin);
      return;
    }
    if (tool === "place") {
      const placement = beginPlacement(origin);
      if (!placement) return;
      const { image, restorePosition } = placement;
      gesture = { id: event.pointerId, origin, image, x: image.x, y: image.y,
        width: image.width, height: image.height, restorePosition, before };
    } else if (tool === "rectangle") {
      selection = { ...origin, width: 0, height: 0 };
      gesture = { id: event.pointerId, origin, before };
    } else if (tool === "measure") {
      measurement = { start: origin, end: origin };
      gesture = { id: event.pointerId, origin, measure: true, before };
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
      gesture = { id: event.pointerId, origin, image, corner, x, y, width, height, before };
    }
    canvas.setPointerCapture(event.pointerId);
    updateControls();
    redraw();
  });

  function updateGesture(event) {
    if (gesture?.id !== event.pointerId || gesture.slicePoint) return;
    const point = pointerPosition(event);
    const { id, origin, area, threshold, before } = gesture;
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    if (area) {
      if (Math.hypot(dx, dy) < threshold) return;
      copiedSelection = captureSelection(area);
      const bounds = area.bounds;
      const image = startNewCopy({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 });
      gesture = { id, origin, image, x: image.x, y: image.y, width: image.width, height: image.height, before };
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
    const {before,measure} = gesture;
    if (selection && (selection.width < 4 || selection.height < 4)) selection = frozenRectangle?.bounds;
    gesture = undefined;
    finishPlacement();
    if (!measure) rememberEdit(before);
  });

  function cancelGesture(event) {
    if (gesture?.id !== event.pointerId) return;
    const { before } = gesture;
    gesture = undefined;
    restoreRoom(before);
    releaseUnusedPictures();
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
    // Roll back a possible first-finger edit before switching to pinch zoom.
    gesture = undefined;
    restoreRoom(touchStart.snapshot);
    releaseUnusedPictures();
  }

  workspace.addEventListener("pointerdown", event => {
    if (event.pointerType !== "touch") return;
    if (!touches.size) {
      touchStart = { id: event.pointerId, snapshot: roomState() };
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
      releaseUnusedPictures();
      updateControls();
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
    if(next!=="draw"){drawingBinding.clear();drawingTools.set(false,false);}
    if (frozenPage) return;
    if (gesture && tool !== next) cancelGesture({pointerId:gesture.id});
    if (tool !== next) {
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
    const before = roomState();
    if (!slice || slice.closed) slice = { points: [] };
    const first = slice.points[0];
    const radius = 12 * pageWidth / Math.max(canvas.clientWidth, 1);
    if (slice.points.length >= 3 && Math.hypot(point.x - first.x, point.y - first.y) <= radius) {
      finishSlice();
      return;
    }
    slice.points.push(point);
    rememberEdit(before);
    updateControls();
    redraw();
  }

  function finishSlice() {
    const bounds = sliceBounds();
    if (!bounds) {
      status("Place at least three dots that enclose an area.", true);
      return;
    }
    const before = roomState();
    slice.bounds = bounds;
    slice.closed = true;
    rememberEdit(before);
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
    return { kind, width, height, picture: trackPicture({ drawable: bitmap, close() { bitmap.width=bitmap.height=1; } }) };
  }

  async function publishCopiedSelection(captured,placement=false){
    try{
      const png=new Promise(resolve=>captured.picture.drawable.toBlob(resolve,"image/png"));
      const system=await officeDrawing.copyImage(png);
      status(system?(placement?"Selection copied to clipboard. Click to place a copy, or paste in any suite.":"Selection copied to the clipboard.")
        :"Selection copied in OfficeLite. Use Paste in any suite.");
    }catch(error){status(error.message||"Could not copy the selection.",true);}
    finally{releaseUnusedPictures();}
  }
  function copySelection(area) {
    if (!canCopyAreaToClipboard(area)) return;
    const before = roomState(),captured=captureSelection(area);
    const placement=canCopyArea(area);
    if(placement){
      copiedSelection=captured;
      movingCopy=undefined;
      setTool("place");
      rememberEdit(before);
    }
    // Copy Rectangle, Copy Slice and the context menu all publish the same image
    // while retaining the room's in-place copy feature.
    void publishCopiedSelection(captured,placement);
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
    if (busy || frozenPage || !activeImage?.copyKind || draftCopy) return;
    const before = roomState();
    activeImage.locked = !activeImage.locked;
    rememberEdit(before);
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
    const before = roomState();
    void prepare("Freezing the selected rectangle…", async () => {
      frozenRectangle = { bounds, file: await rasterPrint(bounds) };
      rememberEdit(before);
    });
  };
  clearRectangleButton.onclick = () => {
    if (busy || frozenPage) return;
    const before = roomState();
    selection = frozenRectangle = undefined;
    rememberEdit(before);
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
      copy: canCopyAreaToClipboard(area),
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
    const before = roomState();
    if (area.kind === "slice") slice = undefined;
    else {
      if (area.bounds === frozenRectangle?.bounds) frozenRectangle = undefined;
      selection = frozenRectangle?.bounds;
    }
    rememberEdit(before);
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
      const before = roomState();
      image.locked = false;
      movingCopy = image;
      setTool("place");
      if (before.images.find(item=>item.id===image.id)?.locked) rememberEdit(before);
    } else if (action === "place") {
      const before = roomState();
      if (beginPlacement(point)) { finishPlacement(); rememberEdit(before); }
    }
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
    if (gesture) cancelGesture({pointerId:gesture.id});
    dismissActions();
    touches.clear();
    touchStart = pinch = undefined;
    touchNavigation = false;
    releaseUnusedPictures();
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
    const before = roomState();
    frozenPage = undefined;
    rememberEdit(before);
    updateControls();
    redraw();
    defaultStatus();
    canvas.focus({ preventScroll: true });
  };

  freezeButton.onclick = () => {
    if (freezeButton.disabled || !canPrepareSnapshot()) return;
    dismissActions();
    const before = roomState();
    void prepare("Freezing the layout…", async () => {
      frozenPage = await roomSnapshot();
      officeAutoSave.image(frozenPage.file);
      rememberEdit(before);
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
      status(stored.message);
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
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && ["z","y"].includes(key) &&
        !event.target.closest?.("input,textarea,[contenteditable]") && !saveDialog.open) {
      event.preventDefault();
      event.stopPropagation();
      stepHistory(key === "y" || event.shiftKey);
      return;
    }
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
    if (event.key === "Escape" && gesture) {
      event.preventDefault();
      event.stopPropagation();
      cancelGesture({pointerId:gesture.id});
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
      const before = roomState();
      const step = event.shiftKey ? 10 : 1;
      place(activeImage, activeImage.x + move[0] * step, activeImage.y + move[1] * step);
      rememberEdit(before);
      redraw();
    }
  });
  room.addEventListener("paste", event => {
    if(event.target.closest?.("input,textarea,[contenteditable]"))return;
    const files = Array.from(event.clipboardData.files);
    if(officeDrawing.hasImageCopy(true)||(!files.length&&!event.clipboardData.getData("text/plain")&&officeDrawing.hasImageCopy())){
      event.preventDefault();event.stopPropagation();void officeDrawing.pasteImages(addFiles).catch(error=>status(error.message,true));return;
    }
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

  const drawingTools=officeDrawing.toolbar(byId("image-room-drawing"),byId("image-room-common"),active=>setTool(active?"draw":"move"));
  const drawingBinding=officeDrawing.bind(canvas,page,drawingTools,{
    enabled:()=>!busy&&!frozenPage&&!draftCopy,size:()=>({width:pageWidth,height:pageHeight}),
    items:()=>drawings,drawing:item=>item,
    status:message=>status(message),
    copyLasso:async points=>{const captured=captureSelection({kind:"slice",bounds:officeDrawing.selectionBounds(points),points});try{return await new Promise(resolve=>captured.picture.drawable.toBlob(resolve,"image/png"));}finally{releaseUnusedPictures();}},
    add:drawing=>{const before=roomState();drawings=[...drawings,drawing];rememberEdit(before);redraw();},
    erase:items=>{const before=roomState();drawings=drawings.filter(d=>!items.has(d));rememberEdit(before);redraw();drawingBinding.refresh();},
    replace:(item,replacement)=>{const before=roomState();drawings=drawings.map(d=>d===item?replacement:d);rememberEdit(before);redraw();},
    preview:(item,replacement)=>{drawingPreview=item?{item,replacement}:null;redraw();return true;}
  });
  byId("image-room-all").onclick=()=>{
    if(busy||frozenPage)return;setTool("rectangle");selection={x:0,y:0,width:pageWidth,height:pageHeight};
    redraw();updateControls();status("Selected the full page.");
  };
  byId("image-room-clear-all").onclick=()=>{
    if(busy||frozenPage||gesture||touchNavigation||(!images.length&&!drawings.length&&!draftCopy&&!copiedSelection))return;
    if(!confirm("Clear all images and drawings from this Image Room page? You can use Undo."))return;
    const before=roomState();
    dismissActions();drawingBinding.clear();
    images.length=0;drawings=[];draftCopy=activeImage=movingCopy=copiedSelection=selection=frozenRectangle=measurement=slice=undefined;
    setTool("move",false);updateImageMenu();rememberEdit(before);redraw();
    status("Image Room page cleared.");
  };
  async function copyRoomToClipboard(){
    if(busy)return;
    if(tool==="place"&&copiedSelection&&!activeImage)return publishCopiedSelection(copiedSelection,true);
    const area=selectedArea() || (activeImage?{kind:"rectangle",bounds:activeImage}:null)
      || {kind:"rectangle",bounds:{x:0,y:0,width:pageWidth,height:pageHeight}};
    return publishCopiedSelection(captureSelection(area));
  }
  byId("image-room-copy").onclick=()=>void copyRoomToClipboard();
  byId("image-room-paste").onclick=async()=>{
    try{await officeDrawing.pasteImages(files=>addFiles(files));}
    catch(error){status(error.message||"Press Ctrl+V to paste an image.",true);}
  };
  room.addEventListener("keydown",event=>{
    if(event.target!==canvas)return;
    if(event.key==="Escape"&&drawingTools.active){event.preventDefault();event.stopImmediatePropagation();drawingTools.set(false);}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="a"){event.preventDefault();event.stopImmediatePropagation();byId("image-room-all").click();}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="c"){event.preventDefault();event.stopImmediatePropagation();void copyRoomToClipboard();}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="v"&&officeDrawing.hasImageCopy(true)){event.preventDefault();event.stopImmediatePropagation();byId("image-room-paste").click();}
  },true);
  openButton.onclick = openRoom;
  closeButton.onclick = () => room.close();
  room.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  new ResizeObserver(fitPage).observe(workspace);
  return { openFiles, openSelection, openSlice, hasImages: () => images.length > 0 || drawings.length > 0 || Boolean(draftCopy) };
})();
