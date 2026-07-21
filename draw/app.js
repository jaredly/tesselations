import {
  DEFAULT_RHOMBUS_ANGLE_DEGREES,
  POINT_A,
  POINT_B,
  SAMPLE_DISTANCE,
  buildCompletedPath,
  cloneNodes,
  closestCubicParameter,
  collapseHandle,
  createBaselineNodes,
  deleteNode,
  edgePlacementMatrix,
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
  reflectPathAcrossBaseline,
  reshapeSegment,
  resolveRhombusAngleDegrees,
  rhombusEditorGuidePath,
  segmentFromNodes,
  serializePath,
  splitSegment,
  tileEdges,
} from "./geometry.js";
import { renderBoardPreview } from "./board-preview.js";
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
const redSideButton = document.querySelector("#red-side-button");
const blueSideButton = document.querySelector("#blue-side-button");
const segmentHitLayer = document.querySelector("#segment-hit-layer");
const handleLineLayer = document.querySelector("#handle-line-layer");
const handleLayer = document.querySelector("#handle-layer");
const anchorLayer = document.querySelector("#anchor-layer");
const tileGrid = document.querySelector("#tile-grid");
const pathModeButton = document.querySelector("#path-mode-button");
const drawModeButton = document.querySelector("#draw-mode-button");
const hexShapeButton = document.querySelector("#hex-shape-button");
const squareShapeButton = document.querySelector("#square-shape-button");
const rhombusShapeButton = document.querySelector("#rhombus-shape-button");
const rhombusAngleControl = document.querySelector("#rhombus-angle-control");
const rhombusAngleRange = document.querySelector("#rhombus-angle-range");
const rhombusAngleNumber = document.querySelector("#rhombus-angle-number");
const undoButton = document.querySelector("#undo-button");
const redoButton = document.querySelector("#redo-button");
const deleteModeButton = document.querySelector("#delete-mode-button");
const clearButton = document.querySelector("#clear-button");
const drawStatus = document.querySelector("#draw-status");
const previewButton = document.querySelector("#preview-button");
const previewDialog = document.querySelector("#preview-dialog");
const previewSeed = document.querySelector("#preview-seed");
const previewStatus = document.querySelector("#preview-status");
const boardPreviewSurface = document.querySelector("#board-preview-surface");
const regeneratePreviewButton = document.querySelector("#regenerate-preview-button");
const downloadPreviewButton = document.querySelector("#download-preview-button");
const pathDataButton = document.querySelector("#path-data-button");
const pathDialog = document.querySelector("#path-dialog");
const pathDialogTitle = document.querySelector("#path-dialog-title");
const pathDataLabel = document.querySelector("#path-data-label");
const pathData = document.querySelector("#path-data");
const pathDataDescription = document.querySelector("#path-data-description");
const importButton = document.querySelector("#import-button");
const copyButton = document.querySelector("#copy-button");
const dialogStatus = document.querySelector("#dialog-status");

const state = {
  shape: "hex",
  rhombusAngleDegrees: DEFAULT_RHOMBUS_ANGLE_DEGREES,
  mode: "path",
  activeColor: "red",
  paths: {
    red: {
      path: { nodes: createBaselineNodes() },
      draw: { rawPoints: [] },
    },
    blue: { path: null, draw: null },
  },
  histories: {
    red: {
      path: { past: [], future: [] },
      draw: { past: [], future: [] },
    },
    blue: {
      path: { past: [], future: [] },
      draw: { past: [], future: [] },
    },
  },
  interaction: null,
  framePending: false,
  deleteMode: false,
  touchControlsAvailable: globalThis.matchMedia?.("(pointer: coarse)").matches ?? false,
  normalizedPathData: {
    red: "M 0 0 C 0 0 1 0 1 0",
    blue: "M 0 0 C 0 0 1 0 1 0",
  },
  pathDataDirty: false,
  lastTouchTap: null,
  suppressDblClickUntil: 0,
  modifierDeleteTime: 0,
  preview: {
    seed: null,
    svg: null,
    snapshot: null,
  },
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

function setPreviewStatus(message, kind = "") {
  if (!previewStatus) {
    return;
  }
  previewStatus.value = message;
  previewStatus.dataset.kind = kind;
}

function clearBoardPreview() {
  state.preview.svg = null;
  boardPreviewSurface?.replaceChildren();
  if (downloadPreviewButton) {
    downloadPreviewButton.disabled = true;
  }
}

function currentPreviewSnapshot() {
  return Object.freeze({
    shape: state.shape,
    ...(state.shape === "rhombus"
      ? { rhombusAngleDegrees: state.rhombusAngleDegrees }
      : {}),
    redPathData: serializePath(normalizeEditorPath(currentPath("red"))),
    bluePathData: serializePath(normalizeEditorPath(currentPath("blue"))),
  });
}

function insertBoardPreview(svg) {
  if (!boardPreviewSurface) {
    throw new Error("Board preview surface is unavailable.");
  }
  const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = parsed.documentElement;
  if (root.localName !== "svg" || root.namespaceURI !== SVG_NS
    || parsed.querySelector("parsererror")) {
    throw new Error("The generated board SVG could not be parsed.");
  }
  boardPreviewSurface.replaceChildren(document.importNode(root, true));
}

function renderPreviewSnapshot({ regenerate = false } = {}) {
  const snapshot = state.preview.snapshot;
  if (snapshot === null) {
    return;
  }
  if (regeneratePreviewButton) {
    regeneratePreviewButton.disabled = true;
  }
  if (downloadPreviewButton) {
    downloadPreviewButton.disabled = true;
  }
  boardPreviewSurface?.setAttribute("aria-busy", "true");
  setPreviewStatus("");

  try {
    const result = renderBoardPreview({
      ...snapshot,
      ...(!regenerate && state.preview.seed !== null
        ? { seed: state.preview.seed }
        : {}),
    });
    state.preview.seed = result.seed;
    if (previewSeed) {
      previewSeed.value = result.seed;
    }
    if (result.status !== "solved") {
      clearBoardPreview();
      setPreviewStatus(`Unable to generate preview (${result.status}).`, "error");
      return;
    }
    insertBoardPreview(result.svg);
    state.preview.svg = result.svg;
    if (downloadPreviewButton) {
      downloadPreviewButton.disabled = false;
    }
    setPreviewStatus("Preview ready.", "success");
  } catch (error) {
    clearBoardPreview();
    setPreviewStatus("Unable to render the board preview.", "error");
    console.error("Board preview failed", error);
  } finally {
    boardPreviewSurface?.setAttribute("aria-busy", "false");
    if (regeneratePreviewButton) {
      regeneratePreviewButton.disabled = false;
    }
  }
}

function openBoardPreview() {
  if (!previewDialog) {
    return;
  }
  state.preview.snapshot = currentPreviewSnapshot();
  if (!previewDialog.open) {
    previewDialog.showModal();
  }
  renderPreviewSnapshot();
}

function downloadBoardPreview() {
  if (state.preview.svg === null || state.preview.snapshot === null) {
    return;
  }
  const blob = new Blob([state.preview.svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `tessera-${state.preview.snapshot.shape}-10x10.svg`;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function previewPoints(system) {
  return system.vertices.map((point) => `${point.x},${point.y}`).join(" ");
}

function currentPreviewSystem() {
  return previewSystem(state.shape, state.rhombusAngleDegrees);
}

function createPreviews() {
  if (!tileGrid) {
    return;
  }
  const system = currentPreviewSystem();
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
    const redSourceId = `${state.shape}-tile-path-red-${tileType}`;
    const blueSourceId = `${state.shape}-tile-path-blue-${tileType}`;
    const redSource = svgElement("path", {
      id: redSourceId,
      d: state.normalizedPathData.red,
    });
    const blueSource = svgElement("path", {
      id: blueSourceId,
      d: state.normalizedPathData.blue,
    });
    defs.append(redSource, blueSource);
    svg.append(defs, svgElement("polygon", { class: "preview-guide", points: previewPoints(system) }));

    const edges = tileEdges(tileType, system);
    for (let direction = 0; direction < system.vertices.length; direction += 1) {
      const label = edges[direction];
      const start = system.vertices[direction];
      const end = system.vertices[(direction + 1) % system.vertices.length];
      svg.append(svgElement("use", {
        href: `#${label.color === "blue" ? blueSourceId : redSourceId}`,
        class: "preview-edge",
        stroke: STROKE_COLORS[label.color],
        transform: matrixAttribute(edgePlacementMatrix(start, end, label.sign)),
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
    previewSources.push({ red: redSource, blue: blueSource });
    previewSvgs.push(svg);
  }
}

function pathState(color = state.activeColor, mode = state.mode) {
  return state.paths[color][mode];
}

function setPathState(value, color = state.activeColor, mode = state.mode) {
  state.paths[color][mode] = value;
}

function activeHistory() {
  return state.histories[state.activeColor][state.mode];
}

function currentPath(color = state.activeColor) {
  const current = pathState(color);
  if (color === "blue" && current === null) {
    return reflectPathAcrossBaseline(currentPath("red"), POINT_A, POINT_B);
  }
  if (state.mode === "path") {
    return nodesToPath(current.nodes);
  }
  const filtered = filterPoints(current.rawPoints, SAMPLE_DISTANCE);
  const oriented = orientPointsTowardA(filtered, POINT_A);
  return buildCompletedPath(oriented);
}

function currentNodes(color = state.activeColor) {
  const current = pathState(color, "path");
  if (current !== null) {
    return current.nodes;
  }
  return parsePathDataToNodes(serializePath(
    reflectPathAcrossBaseline(nodesToPath(state.paths.red.path.nodes), POINT_A, POINT_B),
  ));
}

function ensureExplicitBlue() {
  if (state.activeColor !== "blue" || pathState() !== null) {
    return;
  }
  setPathState(state.mode === "path"
    ? { nodes: cloneNodes(currentNodes("blue")) }
    : { rawPoints: [] });
}

function activeNodes() {
  return currentNodes(state.activeColor);
}

function setActiveNodes(nodes) {
  ensureExplicitBlue();
  pathState().nodes = nodes;
}

function activeRawPoints() {
  return pathState()?.rawPoints ?? [];
}

function setActiveRawPoints(rawPoints) {
  ensureExplicitBlue();
  pathState().rawPoints = rawPoints;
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

  const nodes = activeNodes();

  for (let segmentIndex = 0; segmentIndex < nodes.length - 1; segmentIndex += 1) {
    segmentHitLayer.append(svgElement("path", {
      class: "segment-hit",
      d: segmentPathData(segmentFromNodes(nodes, segmentIndex)),
      "data-edit-kind": "curve",
      "data-segment-index": segmentIndex,
    }));
  }

  for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex += 1) {
    const node = nodes[nodeIndex];
    if (nodeIndex > 0 && nodeIndex < nodes.length - 1) {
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
  const history = activeHistory();
  redSideButton?.setAttribute("aria-pressed", String(state.activeColor === "red"));
  blueSideButton?.setAttribute("aria-pressed", String(state.activeColor === "blue"));
  pathModeButton?.setAttribute("aria-pressed", String(pathMode));
  drawModeButton?.setAttribute("aria-pressed", String(!pathMode));
  hexShapeButton?.setAttribute("aria-pressed", String(state.shape === "hex"));
  squareShapeButton?.setAttribute("aria-pressed", String(state.shape === "square"));
  rhombusShapeButton?.setAttribute("aria-pressed", String(state.shape === "rhombus"));
  if (rhombusAngleControl) {
    rhombusAngleControl.hidden = state.shape !== "rhombus";
  }
  if (rhombusAngleRange) {
    rhombusAngleRange.value = String(state.rhombusAngleDegrees);
  }
  if (rhombusAngleNumber) {
    rhombusAngleNumber.value = String(state.rhombusAngleDegrees);
  }
  undoButton && (undoButton.disabled = history.past.length === 0);
  redoButton && (redoButton.disabled = history.future.length === 0);
  if (deleteModeButton) {
    deleteModeButton.hidden = !pathMode || !state.touchControlsAvailable;
    deleteModeButton.setAttribute("aria-pressed", String(state.deleteMode));
  }
  editor?.classList.toggle("mode-path", pathMode);
  editor?.classList.toggle("mode-draw", !pathMode);
  editor?.classList.toggle("mode-delete", pathMode && state.deleteMode);
  editor?.setAttribute("data-active-color", state.activeColor);
  if (editorHeading) {
    editorHeading.textContent = `${pathMode ? "Edit" : "Draw"} ${state.activeColor} path`;
  }
  if (editorDescription) {
    editorDescription.textContent = pathMode
      ? `Edit the ${state.activeColor} cubic path by moving anchors, controls, or the curve itself.`
      : `Draw the ${state.activeColor} freehand path. The endpoint nearest A becomes the start.`;
  }
  if (pathDataDescription) {
    pathDataDescription.textContent = pathMode
      ? `${state.activeColor === "red" ? "Red" : "Blue"} path mode imports editable M, L, Q, and C commands exactly.`
      : `${state.activeColor === "red" ? "Red" : "Blue"} draw mode samples browser-supported SVG path data into a freehand path.`;
  }
}

function render() {
  state.framePending = false;
  const redPath = currentPath("red");
  const bluePath = currentPath("blue");
  const normalizedRed = normalizeEditorPath(redPath);
  const normalizedBlue = normalizeEditorPath(bluePath);
  state.normalizedPathData.red = serializePath(normalizedRed);
  state.normalizedPathData.blue = serializePath(normalizedBlue);
  editorPath?.setAttribute("d", serializePath(currentPath()));
  renderPathOverlays();

  const viewBox = previewViewBox(normalizedRed, {
    bluePath: normalizedBlue,
    strokeWidth: PREVIEW_STROKE_WIDTH,
    system: currentPreviewSystem(),
  });
  for (const source of previewSources) {
    source.red.setAttribute("d", state.normalizedPathData.red);
    source.blue.setAttribute("d", state.normalizedPathData.blue);
  }
  for (const svg of previewSvgs) {
    svg.setAttribute("viewBox", viewBox);
  }
  if (pathDialog?.open && !state.pathDataDirty && pathData) {
    pathData.value = state.normalizedPathData[state.activeColor];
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
  const current = pathState();
  return state.mode === "path"
    ? { mode: "path", nodes: current === null ? null : cloneNodes(current.nodes) }
    : { mode: "draw", rawPoints: current === null ? null : cloneRawPoints(current.rawPoints) };
}

function snapshotsEqual(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function restoreSnapshot(snapshot) {
  if (snapshot.mode === "path") {
    setPathState(snapshot.nodes === null ? null : { nodes: cloneNodes(snapshot.nodes) });
  } else {
    setPathState(snapshot.rawPoints === null ? null : { rawPoints: cloneRawPoints(snapshot.rawPoints) });
  }
}

function commitHistory(before) {
  const after = activeSnapshot();
  if (before.mode !== state.mode || snapshotsEqual(before, after)) {
    return false;
  }
  const history = activeHistory();
  history.past.push(before);
  history.future = [];
  return true;
}

function undo() {
  const history = activeHistory();
  const previous = history.past.pop();
  if (!previous) {
    return;
  }
  history.future.push(activeSnapshot());
  restoreSnapshot(previous);
  setStatus("Undone");
  render();
}

function redo() {
  const history = activeHistory();
  const next = history.future.pop();
  if (!next) {
    return;
  }
  history.past.push(activeSnapshot());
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
  cancelInteraction();
  state.mode = mode;
  state.deleteMode = false;
  state.lastTouchTap = null;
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
    restoreSnapshot(interaction.before);
  }
}

function switchColor(color) {
  if ((color !== "red" && color !== "blue") || color === state.activeColor) {
    return;
  }
  cancelInteraction();
  state.activeColor = color;
  state.deleteMode = false;
  state.lastTouchTap = null;
  state.pathDataDirty = false;
  setStatus(color === "red" ? "Editing red" : "Editing blue");
  render();
}

function switchShape(shape) {
  if ((shape !== "hex" && shape !== "square" && shape !== "rhombus") || shape === state.shape) {
    return;
  }
  cancelInteraction();
  state.shape = shape;
  state.lastTouchTap = null;
  updateEditorGuide();
  createPreviews();
  setStatus(shape === "rhombus" ? "Rhombus tiles" : (shape === "square" ? "Square tiles" : "Hex tiles"));
  render();
}

function updateEditorGuide() {
  if (!editorBounds) {
    return;
  }
  if (state.shape === "rhombus") {
    editorBounds.setAttribute("d", rhombusEditorGuidePath(state.rhombusAngleDegrees));
  } else {
    editorBounds.setAttribute(
      "d",
      state.shape === "square"
        ? "M 40 210 L 160 90 L 280 210 L 160 330 Z"
        : "M 40 210 L 160 2.153903 L 280 210 L 160 417.846097 Z",
    );
  }
}

function setRhombusAngle(value) {
  let angle;
  try {
    angle = resolveRhombusAngleDegrees(Number(value));
  } catch {
    return false;
  }
  if (angle === state.rhombusAngleDegrees) {
    updateControls();
    return true;
  }
  cancelInteraction();
  state.rhombusAngleDegrees = angle;
  state.lastTouchTap = null;
  updateEditorGuide();
  createPreviews();
  setStatus(`${angle} degree rhombus`);
  render();
  return true;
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
      setActiveNodes(deleteNode(activeNodes(), Number(target.dataset.nodeIndex)));
      setStatus("Point deleted");
    } else if (kind === "incoming" || kind === "outgoing") {
      setActiveNodes(collapseHandle(activeNodes(), Number(target.dataset.nodeIndex), kind));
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
  setActiveRawPoints([point]);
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
  const nodes = activeNodes();
  if (kind === "curve") {
    t = closestCubicParameter(segmentFromNodes(nodes, segmentIndex), point);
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
    startNodes: cloneNodes(nodes),
    before: activeSnapshot(),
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
  const rawPoints = activeRawPoints();
  const previous = rawPoints[rawPoints.length - 1];
  if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) >= SAMPLE_DISTANCE) {
    rawPoints.push(point);
  }
}

function appendFinalPoint(event) {
  const point = editorPoint(event);
  const rawPoints = activeRawPoints();
  const previous = rawPoints[rawPoints.length - 1];
  if (point && (!previous || previous.x !== point.x || previous.y !== point.y)) {
    rawPoints.push(point);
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
      setActiveNodes(moveAnchor(interaction.startNodes, interaction.nodeIndex, delta));
      setStatus("Moving point");
    } else if (interaction.kind === "incoming" || interaction.kind === "outgoing") {
      const original = interaction.startNodes[interaction.nodeIndex][interaction.kind];
      setActiveNodes(moveHandle(interaction.startNodes, interaction.nodeIndex, interaction.kind, {
        x: original.x + delta.x,
        y: original.y + delta.y,
      }));
      setStatus("Moving control");
    } else if (interaction.kind === "curve") {
      setActiveNodes(reshapeSegment(
        interaction.startNodes,
        interaction.segmentIndex,
        interaction.t,
        delta,
      ));
      setStatus("Reshaping curve");
    }
  } catch (error) {
    if (error instanceof RangeError) {
      setActiveNodes(cloneNodes(interaction.startNodes));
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
  const t = closestCubicParameter(segmentFromNodes(activeNodes(), segmentIndex), point);
  const before = activeSnapshot();
  try {
    setActiveNodes(splitSegment(activeNodes(), segmentIndex, t));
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
    restoreSnapshot(interaction.before);
    needsRender = true;
  } else if (interaction.dragStarted) {
    commitHistory(interaction.before);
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
      restoreSnapshot(interaction.before);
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
redSideButton?.addEventListener("click", () => switchColor("red"));
blueSideButton?.addEventListener("click", () => switchColor("blue"));
hexShapeButton?.addEventListener("click", () => switchShape("hex"));
squareShapeButton?.addEventListener("click", () => switchShape("square"));
rhombusShapeButton?.addEventListener("click", () => switchShape("rhombus"));
rhombusAngleRange?.addEventListener("input", () => {
  setRhombusAngle(rhombusAngleRange.value);
});
rhombusAngleNumber?.addEventListener("input", () => {
  if (rhombusAngleNumber.value !== "") {
    setRhombusAngle(rhombusAngleNumber.value);
  }
});
rhombusAngleNumber?.addEventListener("change", () => {
  if (!setRhombusAngle(rhombusAngleNumber.value)) {
    rhombusAngleNumber.value = String(state.rhombusAngleDegrees);
    setStatus("Angle must be between 0 and 180");
  }
});
undoButton?.addEventListener("click", undo);
redoButton?.addEventListener("click", redo);
deleteModeButton?.addEventListener("click", () => {
  state.deleteMode = !state.deleteMode;
  state.lastTouchTap = null;
  setStatus(state.deleteMode ? "Delete on" : "Delete off");
  updateControls();
});
previewButton?.addEventListener("click", openBoardPreview);
regeneratePreviewButton?.addEventListener("click", () => {
  renderPreviewSnapshot({ regenerate: true });
});
downloadPreviewButton?.addEventListener("click", downloadBoardPreview);
previewDialog?.addEventListener("close", () => {
  setPreviewStatus("");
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
  if (state.activeColor === "blue") {
    setPathState(null);
  } else if (state.mode === "path") {
    setPathState({ nodes: createBaselineNodes() });
  } else {
    setPathState({ rawPoints: [] });
  }
  state.deleteMode = false;
  commitHistory(before);
  setStatus(state.activeColor === "blue" ? "Using red mirror" : "Cleared");
  render();
});

pathDataButton?.addEventListener("click", () => {
  if (!pathDialog || !pathData) {
    return;
  }
  pathData.value = state.normalizedPathData[state.activeColor];
  const colorName = state.activeColor === "red" ? "Red" : "Blue";
  if (pathDialogTitle) {
    pathDialogTitle.textContent = `${colorName} path data`;
  }
  if (pathDataLabel) {
    pathDataLabel.textContent = `Normalized ${state.activeColor} SVG path`;
  }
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
      setPathState({ nodes: parsePathDataToNodes(pathData.value) });
    } else {
      setPathState({ rawPoints: importedPoints(pathData.value) });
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
