import {
  POINT_A,
  POINT_B,
  SAMPLE_DISTANCE,
  buildCompletedPath,
  cloneNodes,
  closestCubicParameter,
  collapseHandle,
  createBaselineNodes,
  deleteNode,
  edgeMatrix,
  filterPoints,
  isHandleCollapsed,
  mapPointBetweenBaselines,
  matrixAttribute,
  moveAnchor,
  moveHandle,
  nodesToPath,
  normalizeEditorPath,
  orientPointsTowardA,
  previewSystem,
  previewViewBox,
  reshapeSegment,
  segmentFromNodes,
  serializePath,
  splitSegment,
  tileEdges,
} from "./geometry.js";
import { parsePathDataToNodes } from "./path-data.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const STROKE_COLORS = Object.freeze({ red: "#d32f2f", blue: "#1976d2" });
const PREVIEW_STROKE_WIDTH = 0.045;
const DRAG_THRESHOLD_PX = 3;
const DOUBLE_TAP_DELAY_MS = 350;
const DOUBLE_TAP_DISTANCE_PX = 22;

const editor = document.querySelector("#path-editor");
const editorPath = document.querySelector("#editor-path");
const editorHeading = document.querySelector("#editor-heading");
const editorDescription = document.querySelector("#editor-description");
const editorBounds = document.querySelector("#editor-bounds");
const segmentHitLayer = document.querySelector("#segment-hit-layer");
const handleLineLayer = document.querySelector("#handle-line-layer");
const handleLayer = document.querySelector("#handle-layer");
const anchorLayer = document.querySelector("#anchor-layer");
const tileGrid = document.querySelector("#tile-grid");
const pathModeButton = document.querySelector("#path-mode-button");
const drawModeButton = document.querySelector("#draw-mode-button");
const hexShapeButton = document.querySelector("#hex-shape-button");
const squareShapeButton = document.querySelector("#square-shape-button");
const undoButton = document.querySelector("#undo-button");
const redoButton = document.querySelector("#redo-button");
const deleteModeButton = document.querySelector("#delete-mode-button");
const clearButton = document.querySelector("#clear-button");
const drawStatus = document.querySelector("#draw-status");
const pathDataButton = document.querySelector("#path-data-button");
const pathDialog = document.querySelector("#path-dialog");
const pathData = document.querySelector("#path-data");
const pathDataDescription = document.querySelector("#path-data-description");
const importButton = document.querySelector("#import-button");
const copyButton = document.querySelector("#copy-button");
const dialogStatus = document.querySelector("#dialog-status");

const state = {
  shape: "hex",
  mode: "path",
  nodes: createBaselineNodes(),
  rawPoints: [],
  interaction: null,
  framePending: false,
  deleteMode: false,
  touchControlsAvailable: globalThis.matchMedia?.("(pointer: coarse)").matches ?? false,
  history: { past: [], future: [] },
  normalizedPathData: "M 0 0 C 0 0 1 0 1 0",
  pathDataDirty: false,
  lastTouchTap: null,
  suppressDblClickUntil: 0,
  modifierDeleteTime: 0,
};

const previewSources = [];
const previewSvgs = [];

const measurementSvg = document.createElementNS(SVG_NS, "svg");
measurementSvg.classList.add("measurement-svg");
measurementSvg.setAttribute("aria-hidden", "true");
const measurementPath = document.createElementNS(SVG_NS, "path");
measurementSvg.append(measurementPath);
document.body.append(measurementSvg);

function svgElement(name, attributes = {}) {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, String(value));
  }
  return element;
}

function setStatus(message) {
  if (drawStatus) {
    drawStatus.value = message;
  }
}

function setDialogStatus(message, kind = "") {
  if (!dialogStatus) {
    return;
  }
  dialogStatus.value = message;
  dialogStatus.dataset.kind = kind;
}

function previewPoints(system) {
  return system.vertices.map((point) => `${point.x},${point.y}`).join(" ");
}

function createPreviews() {
  if (!tileGrid) {
    return;
  }
  const system = previewSystem(state.shape);
  tileGrid.replaceChildren();
  previewSources.length = 0;
  previewSvgs.length = 0;
  for (let tileType = 0; tileType < system.typeCount; tileType += 1) {
    const figure = document.createElement("figure");
    figure.className = "tile-preview";
    const svg = svgElement("svg", {
      viewBox: "-1.2425 -1.2425 2.485 2.485",
      role: "img",
      "aria-label": `Tile type ${tileType} preview`,
      preserveAspectRatio: "xMidYMid meet",
    });
    const defs = svgElement("defs");
    const sourceId = `${state.shape}-tile-path-${tileType}`;
    const source = svgElement("path", { id: sourceId, d: state.normalizedPathData });
    defs.append(source);
    svg.append(defs, svgElement("polygon", { class: "preview-guide", points: previewPoints(system) }));

    const edges = tileEdges(tileType, system);
    for (let direction = 0; direction < system.vertices.length; direction += 1) {
      const label = edges[direction];
      const start = system.vertices[direction];
      const end = system.vertices[(direction + 1) % system.vertices.length];
      svg.append(svgElement("use", {
        href: `#${sourceId}`,
        class: "preview-edge",
        stroke: STROKE_COLORS[label.color],
        transform: matrixAttribute(edgeMatrix(start, end, label.color, label.sign)),
        "data-tile-type": tileType,
        "data-edge": direction,
        "data-color": label.color,
        "data-sign": label.sign,
      }));
    }

    const caption = document.createElement("figcaption");
    caption.textContent = `Type ${tileType}`;
    figure.append(svg, caption);
    tileGrid.append(figure);
    previewSources.push(source);
    previewSvgs.push(svg);
  }
}

function currentPath() {
  if (state.mode === "path") {
    return nodesToPath(state.nodes);
  }
  const filtered = filterPoints(state.rawPoints, SAMPLE_DISTANCE);
  const oriented = orientPointsTowardA(filtered, POINT_A);
  return buildCompletedPath(oriented);
}

function segmentPathData(segment) {
  return serializePath({
    start: segment.start,
    commands: [{
      kind: "cubic",
      control1: segment.control1,
      control2: segment.control2,
      end: segment.end,
    }],
  });
}

function renderPathOverlays() {
  if (!segmentHitLayer || !handleLineLayer || !handleLayer || !anchorLayer) {
    return;
  }
  segmentHitLayer.replaceChildren();
  handleLineLayer.replaceChildren();
  handleLayer.replaceChildren();
  anchorLayer.replaceChildren();
  if (state.mode !== "path") {
    return;
  }

  for (let segmentIndex = 0; segmentIndex < state.nodes.length - 1; segmentIndex += 1) {
    segmentHitLayer.append(svgElement("path", {
      class: "segment-hit",
      d: segmentPathData(segmentFromNodes(state.nodes, segmentIndex)),
      "data-edit-kind": "curve",
      "data-segment-index": segmentIndex,
    }));
  }

  for (let nodeIndex = 0; nodeIndex < state.nodes.length; nodeIndex += 1) {
    const node = state.nodes[nodeIndex];
    if (nodeIndex > 0 && nodeIndex < state.nodes.length - 1) {
      anchorLayer.append(
        svgElement("circle", {
          class: "anchor-point",
          cx: node.anchor.x,
          cy: node.anchor.y,
          r: 5,
          "aria-hidden": "true",
        }),
        svgElement("circle", {
          class: "anchor-hit",
          cx: node.anchor.x,
          cy: node.anchor.y,
          r: 11,
          "data-edit-kind": "anchor",
          "data-node-index": nodeIndex,
        }),
      );
    }

    for (const handle of ["incoming", "outgoing"]) {
      if (isHandleCollapsed(node, handle)) {
        continue;
      }
      const point = node[handle];
      handleLineLayer.append(svgElement("line", {
        class: "handle-line",
        x1: node.anchor.x,
        y1: node.anchor.y,
        x2: point.x,
        y2: point.y,
      }));
      handleLayer.append(
        svgElement("circle", {
          class: "control-point",
          cx: point.x,
          cy: point.y,
          r: 4,
          "aria-hidden": "true",
        }),
        svgElement("circle", {
          class: "control-hit",
          cx: point.x,
          cy: point.y,
          r: 10,
          "data-edit-kind": handle,
          "data-node-index": nodeIndex,
        }),
      );
    }
  }
}

function updateControls() {
  const pathMode = state.mode === "path";
  pathModeButton?.setAttribute("aria-pressed", String(pathMode));
  drawModeButton?.setAttribute("aria-pressed", String(!pathMode));
  hexShapeButton?.setAttribute("aria-pressed", String(state.shape === "hex"));
  squareShapeButton?.setAttribute("aria-pressed", String(state.shape === "square"));
  undoButton && (undoButton.disabled = state.history.past.length === 0);
  redoButton && (redoButton.disabled = state.history.future.length === 0);
  if (deleteModeButton) {
    deleteModeButton.hidden = !pathMode || !state.touchControlsAvailable;
    deleteModeButton.setAttribute("aria-pressed", String(state.deleteMode));
  }
  editor?.classList.toggle("mode-path", pathMode);
  editor?.classList.toggle("mode-draw", !pathMode);
  editor?.classList.toggle("mode-delete", pathMode && state.deleteMode);
  if (editorHeading) {
    editorHeading.textContent = pathMode ? "Edit path" : "Draw path";
  }
  if (editorDescription) {
    editorDescription.textContent = pathMode
      ? "Edit a cubic path by moving anchors, controls, or the curve itself."
      : "Draw a freehand path. The endpoint nearest A becomes the start.";
  }
  if (pathDataDescription) {
    pathDataDescription.textContent = pathMode
      ? "Path mode imports editable M, L, Q, and C commands exactly."
      : "Draw mode samples browser-supported SVG path data into a freehand path.";
  }
}

function render() {
  state.framePending = false;
  const path = currentPath();
  const normalized = normalizeEditorPath(path);
  state.normalizedPathData = serializePath(normalized);
  editorPath?.setAttribute("d", serializePath(path));
  renderPathOverlays();

  const viewBox = previewViewBox(normalized, {
    strokeWidth: PREVIEW_STROKE_WIDTH,
    system: previewSystem(state.shape),
  });
  for (const source of previewSources) {
    source.setAttribute("d", state.normalizedPathData);
  }
  for (const svg of previewSvgs) {
    svg.setAttribute("viewBox", viewBox);
  }
  if (pathDialog?.open && !state.pathDataDirty && pathData) {
    pathData.value = state.normalizedPathData;
  }
  updateControls();
}

function scheduleRender() {
  if (!state.framePending) {
    state.framePending = true;
    requestAnimationFrame(render);
  }
}

function editorPoint(event) {
  const matrix = editor?.getScreenCTM();
  if (!matrix) {
    return null;
  }
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  return Number.isFinite(point.x) && Number.isFinite(point.y)
    ? { x: point.x, y: point.y }
    : null;
}

function cloneRawPoints(points) {
  return points.map((point) => ({ ...point }));
}

function activeSnapshot() {
  return state.mode === "path"
    ? { mode: "path", nodes: cloneNodes(state.nodes) }
    : { mode: "draw", rawPoints: cloneRawPoints(state.rawPoints) };
}

function snapshotsEqual(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function restoreSnapshot(snapshot) {
  if (snapshot.mode === "path") {
    state.nodes = cloneNodes(snapshot.nodes);
  } else {
    state.rawPoints = cloneRawPoints(snapshot.rawPoints);
  }
}

function commitHistory(before) {
  const after = activeSnapshot();
  if (before.mode !== state.mode || snapshotsEqual(before, after)) {
    return false;
  }
  state.history.past.push(before);
  state.history.future = [];
  return true;
}

function undo() {
  const previous = state.history.past.pop();
  if (!previous) {
    return;
  }
  state.history.future.push(activeSnapshot());
  restoreSnapshot(previous);
  setStatus("Undone");
  render();
}

function redo() {
  const next = state.history.future.pop();
  if (!next) {
    return;
  }
  state.history.past.push(activeSnapshot());
  restoreSnapshot(next);
  setStatus("Redone");
  render();
}

function releaseInteractionPointer(interaction) {
  if (editor?.hasPointerCapture(interaction.pointerId)) {
    editor.releasePointerCapture(interaction.pointerId);
  }
}

function switchMode(mode) {
  if ((mode !== "path" && mode !== "draw") || mode === state.mode) {
    return;
  }
  if (state.interaction) {
    const interaction = state.interaction;
    state.interaction = null;
    releaseInteractionPointer(interaction);
  }
  state.mode = mode;
  state.nodes = createBaselineNodes();
  state.rawPoints = [];
  state.deleteMode = false;
  state.lastTouchTap = null;
  state.history = { past: [], future: [] };
  state.pathDataDirty = false;
  setStatus(mode === "path" ? "Path mode" : "Draw mode");
  render();
}

function cancelInteraction() {
  const interaction = state.interaction;
  if (!interaction) {
    return;
  }
  state.interaction = null;
  releaseInteractionPointer(interaction);
  if (interaction.kind === "draw") {
    restoreSnapshot(interaction.before);
  } else {
    state.nodes = cloneNodes(interaction.startNodes);
  }
}

function switchShape(shape) {
  if ((shape !== "hex" && shape !== "square") || shape === state.shape) {
    return;
  }
  cancelInteraction();
  state.shape = shape;
  state.lastTouchTap = null;
  editorBounds?.setAttribute(
    "d",
    shape === "square"
      ? "M 40 210 L 160 90 L 280 210 L 160 330 Z"
      : "M 40 210 L 160 2.153903 L 280 210 L 160 417.846097 Z",
  );
  createPreviews();
  setStatus(shape === "square" ? "Square tiles" : "Hex tiles");
  render();
}

function editTarget(event) {
  const element = event.target instanceof Element
    ? event.target.closest("[data-edit-kind]")
    : null;
  return element && editor?.contains(element) ? element : null;
}

function editTargetAtClientPoint(event) {
  const direct = editTarget(event);
  if (direct) {
    return direct;
  }
  const element = document.elementFromPoint(event.clientX, event.clientY);
  const target = element instanceof Element ? element.closest("[data-edit-kind]") : null;
  return target && editor?.contains(target) ? target : null;
}

function observeTouch(event) {
  if (event.pointerType === "touch" && !state.touchControlsAvailable) {
    state.touchControlsAvailable = true;
    updateControls();
  }
}

function deleteTarget(target) {
  const kind = target?.dataset.editKind;
  const before = activeSnapshot();
  try {
    if (kind === "anchor") {
      state.nodes = deleteNode(state.nodes, Number(target.dataset.nodeIndex));
      setStatus("Point deleted");
    } else if (kind === "incoming" || kind === "outgoing") {
      state.nodes = collapseHandle(state.nodes, Number(target.dataset.nodeIndex), kind);
      setStatus("Control deleted");
    } else {
      return false;
    }
  } catch {
    return false;
  }
  commitHistory(before);
  state.modifierDeleteTime = performance.now();
  render();
  return true;
}

function beginDrawInteraction(event, point) {
  const before = activeSnapshot();
  state.rawPoints = [point];
  state.interaction = {
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    kind: "draw",
    before,
  };
  editor.setPointerCapture(event.pointerId);
  setStatus("Drawing");
  scheduleRender();
}

function beginPathInteraction(event, point, target) {
  const kind = target?.dataset.editKind;
  if (!kind) {
    return;
  }
  const segmentIndex = Number(target.dataset.segmentIndex);
  const nodeIndex = Number(target.dataset.nodeIndex);
  let t = null;
  if (kind === "curve") {
    t = closestCubicParameter(segmentFromNodes(state.nodes, segmentIndex), point);
  }
  state.interaction = {
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    kind,
    nodeIndex,
    segmentIndex,
    t,
    startPointer: point,
    startClient: { x: event.clientX, y: event.clientY },
    startNodes: cloneNodes(state.nodes),
    dragStarted: false,
  };
  editor.setPointerCapture(event.pointerId);
}

editor?.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) {
    return;
  }
  observeTouch(event);
  const point = editorPoint(event);
  if (!point) {
    return;
  }
  if (state.mode === "draw") {
    beginDrawInteraction(event, point);
    return;
  }
  const target = editTargetAtClientPoint(event);
  if (state.deleteMode && event.pointerType === "touch") {
    if (deleteTarget(target)) {
      event.preventDefault();
    }
    return;
  }
  if ((event.metaKey || event.ctrlKey) && deleteTarget(target)) {
    event.preventDefault();
    return;
  }
  beginPathInteraction(event, point, target);
});

function appendMovePoint(event) {
  const point = editorPoint(event);
  if (!point) {
    return;
  }
  const previous = state.rawPoints[state.rawPoints.length - 1];
  if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) >= SAMPLE_DISTANCE) {
    state.rawPoints.push(point);
  }
}

function appendFinalPoint(event) {
  const point = editorPoint(event);
  const previous = state.rawPoints[state.rawPoints.length - 1];
  if (point && (!previous || previous.x !== point.x || previous.y !== point.y)) {
    state.rawPoints.push(point);
  }
}

function updatePathInteraction(event, interaction) {
  const point = editorPoint(event);
  if (!point) {
    return;
  }
  if (!interaction.dragStarted) {
    const clientDistance = Math.hypot(
      event.clientX - interaction.startClient.x,
      event.clientY - interaction.startClient.y,
    );
    if (clientDistance < DRAG_THRESHOLD_PX) {
      return;
    }
    interaction.dragStarted = true;
  }
  const delta = {
    x: point.x - interaction.startPointer.x,
    y: point.y - interaction.startPointer.y,
  };
  try {
    if (interaction.kind === "anchor") {
      state.nodes = moveAnchor(interaction.startNodes, interaction.nodeIndex, delta);
      setStatus("Moving point");
    } else if (interaction.kind === "incoming" || interaction.kind === "outgoing") {
      const original = interaction.startNodes[interaction.nodeIndex][interaction.kind];
      state.nodes = moveHandle(interaction.startNodes, interaction.nodeIndex, interaction.kind, {
        x: original.x + delta.x,
        y: original.y + delta.y,
      });
      setStatus("Moving control");
    } else if (interaction.kind === "curve") {
      state.nodes = reshapeSegment(
        interaction.startNodes,
        interaction.segmentIndex,
        interaction.t,
        delta,
      );
      setStatus("Reshaping curve");
    }
  } catch (error) {
    if (error instanceof RangeError) {
      state.nodes = cloneNodes(interaction.startNodes);
      setStatus("Move closer to the curve center");
    } else {
      throw error;
    }
  }
  scheduleRender();
}

editor?.addEventListener("pointermove", (event) => {
  const interaction = state.interaction;
  if (!interaction || event.pointerId !== interaction.pointerId) {
    return;
  }
  if (interaction.kind === "draw") {
    const events = typeof event.getCoalescedEvents === "function"
      ? event.getCoalescedEvents()
      : [event];
    for (const coalescedEvent of events) {
      appendMovePoint(coalescedEvent);
    }
    scheduleRender();
  } else {
    updatePathInteraction(event, interaction);
  }
});

function insertAtEvent(event, segmentIndex) {
  const point = editorPoint(event);
  if (!point || !Number.isInteger(segmentIndex)) {
    return false;
  }
  const t = closestCubicParameter(segmentFromNodes(state.nodes, segmentIndex), point);
  const before = activeSnapshot();
  try {
    state.nodes = splitSegment(state.nodes, segmentIndex, t);
  } catch {
    return false;
  }
  commitHistory(before);
  setStatus("Point added");
  render();
  return true;
}

function handleTouchTap(event, interaction) {
  if (interaction.pointerType !== "touch" || interaction.kind !== "curve"
    || interaction.dragStarted || state.deleteMode) {
    state.lastTouchTap = null;
    return;
  }
  const now = performance.now();
  const prior = state.lastTouchTap;
  const isDoubleTap = prior
    && prior.segmentIndex === interaction.segmentIndex
    && now - prior.time <= DOUBLE_TAP_DELAY_MS
    && Math.hypot(event.clientX - prior.x, event.clientY - prior.y) <= DOUBLE_TAP_DISTANCE_PX;
  if (isDoubleTap && insertAtEvent(event, interaction.segmentIndex)) {
    state.lastTouchTap = null;
    state.suppressDblClickUntil = now + 500;
  } else {
    state.lastTouchTap = {
      time: now,
      x: event.clientX,
      y: event.clientY,
      segmentIndex: interaction.segmentIndex,
    };
  }
}

function finishPointer(event, cancelled) {
  const interaction = state.interaction;
  if (!interaction || event.pointerId !== interaction.pointerId) {
    return;
  }
  state.interaction = null;
  let needsRender = false;
  if (interaction.kind === "draw") {
    if (!cancelled) {
      appendFinalPoint(event);
    }
    commitHistory(interaction.before);
    needsRender = true;
  } else if (cancelled) {
    state.nodes = cloneNodes(interaction.startNodes);
    needsRender = true;
  } else if (interaction.dragStarted) {
    commitHistory({ mode: "path", nodes: interaction.startNodes });
    needsRender = true;
  } else {
    handleTouchTap(event, interaction);
  }
  releaseInteractionPointer(interaction);
  setStatus(cancelled ? "Cancelled" : "Ready");
  if (needsRender) {
    scheduleRender();
  }
}

editor?.addEventListener("pointerup", (event) => finishPointer(event, false));
editor?.addEventListener("pointercancel", (event) => finishPointer(event, true));
editor?.addEventListener("lostpointercapture", (event) => {
  if (state.interaction?.pointerId === event.pointerId) {
    const interaction = state.interaction;
    state.interaction = null;
    if (interaction.kind !== "draw") {
      state.nodes = cloneNodes(interaction.startNodes);
    }
    setStatus("Cancelled");
    scheduleRender();
  }
});

editor?.addEventListener("dblclick", (event) => {
  if (state.mode !== "path" || state.deleteMode || performance.now() < state.suppressDblClickUntil) {
    return;
  }
  const target = editTargetAtClientPoint(event);
  if (target?.dataset.editKind === "curve"
    && insertAtEvent(event, Number(target.dataset.segmentIndex))) {
    event.preventDefault();
  }
});

editor?.addEventListener("contextmenu", (event) => {
  if (performance.now() - state.modifierDeleteTime < 500) {
    event.preventDefault();
  }
});

pathModeButton?.addEventListener("click", () => switchMode("path"));
drawModeButton?.addEventListener("click", () => switchMode("draw"));
hexShapeButton?.addEventListener("click", () => switchShape("hex"));
squareShapeButton?.addEventListener("click", () => switchShape("square"));
undoButton?.addEventListener("click", undo);
redoButton?.addEventListener("click", redo);
deleteModeButton?.addEventListener("click", () => {
  state.deleteMode = !state.deleteMode;
  state.lastTouchTap = null;
  setStatus(state.deleteMode ? "Delete on" : "Delete off");
  updateControls();
});

document.addEventListener("keydown", (event) => {
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") {
    return;
  }
  if (event.target instanceof HTMLTextAreaElement
    || event.target instanceof HTMLInputElement) {
    return;
  }
  event.preventDefault();
  if (event.shiftKey) {
    redo();
  } else {
    undo();
  }
});

clearButton?.addEventListener("click", () => {
  const before = activeSnapshot();
  if (state.mode === "path") {
    state.nodes = createBaselineNodes();
  } else {
    state.rawPoints = [];
  }
  state.deleteMode = false;
  commitHistory(before);
  setStatus("Cleared");
  render();
});

pathDataButton?.addEventListener("click", () => {
  if (!pathDialog || !pathData) {
    return;
  }
  pathData.value = state.normalizedPathData;
  state.pathDataDirty = false;
  setDialogStatus("");
  pathDialog.showModal();
  pathData.focus();
  pathData.select();
});

pathData?.addEventListener("input", () => {
  state.pathDataDirty = true;
  setDialogStatus("");
});

pathDialog?.addEventListener("close", () => {
  state.pathDataDirty = false;
  setDialogStatus("");
});

copyButton?.addEventListener("click", async () => {
  if (!pathData) {
    return;
  }
  try {
    if (!navigator.clipboard?.writeText) {
      throw new Error("Clipboard API unavailable");
    }
    await navigator.clipboard.writeText(pathData.value);
    setDialogStatus("Copied path data.", "success");
  } catch {
    pathData.focus();
    pathData.select();
    setDialogStatus("Clipboard unavailable. The path data is selected for manual copy.", "error");
  }
});

function importedPoints(pathValue) {
  const candidate = pathValue.trim();
  if (candidate.length === 0) {
    throw new Error("Enter SVG path data to import.");
  }
  if ((candidate.match(/[Mm]/g)?.length ?? 0) !== 1) {
    throw new Error("Import one continuous SVG subpath.");
  }
  measurementPath.removeAttribute("d");
  measurementPath.setAttribute("d", candidate);
  let totalLength;
  try {
    totalLength = measurementPath.getTotalLength();
  } catch {
    throw new Error("The browser could not parse this SVG path.");
  }
  if (!Number.isFinite(totalLength) || totalLength <= 0) {
    throw new Error("The imported path must have a non-zero length.");
  }
  const sourceStart = measurementPath.getPointAtLength(0);
  const sourceEnd = measurementPath.getPointAtLength(totalLength);
  if (![sourceStart.x, sourceStart.y, sourceEnd.x, sourceEnd.y].every(Number.isFinite)) {
    throw new Error("The imported path contains non-finite coordinates.");
  }
  if (Math.hypot(sourceEnd.x - sourceStart.x, sourceEnd.y - sourceStart.y) <= 1e-8) {
    throw new Error("The imported path must have distinct start and end points.");
  }
  const sampleCount = Math.min(500, Math.max(24, Math.ceil(totalLength / 2)));
  return Array.from({ length: sampleCount + 1 }, (_, index) => {
    const sourcePoint = measurementPath.getPointAtLength(totalLength * index / sampleCount);
    return mapPointBetweenBaselines(sourcePoint, sourceStart, sourceEnd, POINT_A, POINT_B);
  });
}

importButton?.addEventListener("click", () => {
  if (!pathData || !pathDialog) {
    return;
  }
  const before = activeSnapshot();
  try {
    if (state.mode === "path") {
      state.nodes = parsePathDataToNodes(pathData.value);
    } else {
      state.rawPoints = importedPoints(pathData.value);
    }
    state.deleteMode = false;
    state.pathDataDirty = false;
    commitHistory(before);
    setStatus("Imported");
    render();
    pathDialog.close();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to import this path.";
    setDialogStatus(message, "error");
  }
});

createPreviews();
render();

export { state };
