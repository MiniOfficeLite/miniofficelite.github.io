"use strict";
// The sheet selection dot (mouse, finger and pen), long-press actions for touch, and the phone "Tools" toggle.
(() => {
  const holdDelay = 400, slop = 10, edge = 28;
  const cellSelector = "td, th[data-axis]";

  const handle = document.createElement("div");
  handle.id = "sheet-touch-handle";
  handle.setAttribute("aria-hidden", "true");
  handle.hidden = true;
  document.body.append(handle);
  let touchInUse = matchMedia("(pointer: coarse)").matches;
  let gesture = null;

  function placeHandle() {
    handle.hidden = true;
    if (currentMode !== "excel" || !hasSheetSelection || document.querySelector("dialog[open]")) return;
    const { r2, c2 } = getBounds();
    // A merged area draws only its owner cell, so look up the owner of the corner.
    const corner = colToName(c2) + r2;
    const cell = grid.querySelector(`td[data-id="${mergeOwners.get(corner) || corner}"]`);
    if (!cell) return;
    const box = cell.getBoundingClientRect(), view = excelWrap.getBoundingClientRect();
    const floor = Math.min(view.bottom, innerHeight);
    if (box.right < view.left || box.bottom < view.top || box.left > view.right || box.top > floor) return;
    // A wide or tall merged cell can end off screen: keep the handle reachable at the visible edge.
    // The dot follows the sheet zoom so it stays in proportion with the cells.
    const zoom = parseFloat(grid.style.zoom) || 1;
    const dot = Math.min(26, Math.max(5, 12 * zoom));
    // A mouse is precise, so its grab area stays close to the dot and does not cover neighbouring cells.
    const hit = touchInUse ? Math.min(44, Math.max(22, 32 * zoom)) : dot + 6;
    handle.style.setProperty("--dot", dot + "px");
    handle.style.setProperty("--hit", hit + "px");
    handle.style.left = Math.min(box.right, view.right - 14) + "px";
    handle.style.top = Math.min(box.bottom, floor - 14) + "px";
    handle.hidden = false;
  }
  let queued = false;
  function queueHandle() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; placeHandle(); });
  }
  new MutationObserver(queueHandle).observe(grid, { subtree: true, childList: true, attributes: true });
  addEventListener("scroll", queueHandle, true);
  addEventListener("resize", queueHandle);
  addEventListener("click", queueHandle, true);
  addEventListener("pointerdown", event => {
    touchInUse = event.pointerType !== "mouse";
    queueHandle();
  }, true);

  function extendTo(x, y) {
    const view = excelWrap.getBoundingClientRect();
    if (x > view.right - edge) excelWrap.scrollLeft += 24;
    else if (x < view.left + edge) excelWrap.scrollLeft -= 24;
    if (y > Math.min(view.bottom, innerHeight) - edge) excelWrap.scrollTop += 24;
    else if (y < view.top + edge) excelWrap.scrollTop -= 24;
    handle.style.pointerEvents = "none";      // look at the cell under the dot, not at the dot
    const target = document.elementFromPoint(x, y)?.closest(cellSelector);
    handle.style.pointerEvents = "";
    if (!target || !grid.contains(target)) return;
    if (gesture.formula) {
      const point = formulaReferencePoint(target);
      if (point) updatePickedReference(point);
      return;
    }
    const { axis, index, id: cellId } = target.dataset;
    if (axis && axis === selectionAxis) selectHeaders(axis, Number(index), true);
    else if (!axis && selectionAxis === null) {
      selEnd = parseId(cellId);
      updateSelection();
    }
  }

  function start() {
    const target = gesture.target;
    gesture.active = true;
    navigator.vibrate?.(10);
    if (beginFormulaPick(target, false)) {
      gesture.formula = true;
      return;
    }
    excelWrap.focus({ preventScroll: true });
    const { axis, index, id: cellId } = target.dataset;
    if (axis) selectHeaders(axis, Number(index));
    else {
      const { r, c } = parseId(cellId);
      // Holding inside an existing range keeps it, so the menu can act on all of it.
      gesture.kept = hasSheetSelection && isSelectedSheetCell(r, c, getBounds());
      if (!gesture.kept) selectCell(r, c);
    }
  }

  function move(event) {
    if (!gesture) return;
    const touch = event.touches[0];
    const far = Math.hypot(touch.clientX - gesture.x, touch.clientY - gesture.y) > slop;
    if (!gesture.active) {
      if (far) finish();           // an ordinary swipe scrolls the sheet
      return;
    }
    event.preventDefault();
    if (!far && !gesture.moved) return;
    if (gesture.kept) {
      const { r, c } = parseId(gesture.target.dataset.id);
      selectCell(r, c);
      gesture.kept = false;
    }
    gesture.moved = true;
    extendTo(touch.clientX, touch.clientY);
  }

  function end(event) {
    if (!gesture) return;
    const { active, moved, formula, fromHandle, target, x, y } = gesture;
    if (active) {
      event.preventDefault();      // no synthetic click that would collapse the range
      if (formulaPick) formulaPick.dragging = false;
      if (!moved && !formula && !fromHandle && event.type === "touchend") {
        const { axis, id: cellId } = target.dataset;
        openEditMenu(x, y, { ...captureEditTarget(), axis, ...(cellId && { cell: mergeOwners.get(cellId) || cellId }) });
      }
    }
    finish();
  }

  function finish() {
    if (!gesture) return;
    clearTimeout(gesture.timer);
    const source = gesture.source;
    source.removeEventListener("touchmove", move);
    source.removeEventListener("touchend", end);
    source.removeEventListener("touchcancel", end);
    gesture = null;
    queueHandle();
  }

  function listen(source) {
    // Listen on the touched node: it keeps receiving the touch even if the grid redraws.
    source.addEventListener("touchmove", move, { passive: false });
    source.addEventListener("touchend", end, { passive: false });
    source.addEventListener("touchcancel", end);
  }

  grid.addEventListener("touchstart", event => {
    finish();
    const target = event.target.closest(cellSelector);
    if (event.touches.length !== 1 || !target || event.target.matches("input, .size-grip")) return;
    const { clientX: x, clientY: y } = event.touches[0];
    gesture = { target, source: event.target, x, y, timer: setTimeout(start, holdDelay) };
    listen(event.target);
  }, { passive: true });

  function grabRange() {
    const bounds = getBounds();
    selectCell(bounds.r1, bounds.c1);
    selEnd = parseId(colToName(bounds.c2) + bounds.r2);
    updateSelection();
  }

  handle.addEventListener("touchstart", event => {
    finish();
    event.preventDefault();
    const { clientX: x, clientY: y } = event.touches[0];
    grabRange();
    gesture = { source: handle, x, y, active: true, fromHandle: true };
    listen(handle);
  }, { passive: false });

  handle.addEventListener("mousedown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    finish();
    grabRange();
    gesture = { source: handle, active: true, fromHandle: true };
    const drag = moveEvent => extendTo(moveEvent.clientX, moveEvent.clientY);
    const drop = () => {
      removeEventListener("mousemove", drag);
      removeEventListener("mouseup", drop);
      removeEventListener("blur", drop);
      finish();
    };
    addEventListener("mousemove", drag);
    addEventListener("mouseup", drop);
    addEventListener("blur", drop);
  });

  // Word tables: stop the page scrolling when a finger lands on a column or row border.
  docPage.addEventListener("touchstart", event => {
    if (event.touches.length !== 1) return;
    const { clientX, clientY } = event.touches[0];
    if (documentResizeHit({ target: event.target, clientX, clientY })) event.preventDefault();
  }, { passive: false });

  queueHandle();

  const tools = document.getElementById("app-tools-toggle");
  const topbar = tools.closest(".topbar");
  tools.addEventListener("click", () => {
    const open = topbar.toggleAttribute("data-tools");
    tools.setAttribute("aria-expanded", String(open));
  });
})();
