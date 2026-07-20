import {
  HEX_VERTICES,
  POINT_A,
  POINT_B,
  SAMPLE_DISTANCE,
  buildCompletedPath,
  edgeMatrix,
  filterPoints,
  mapPointBetweenBaselines,
  matrixAttribute,
  normalizeEditorPath,
  orientPointsTowardA,
  previewViewBox,
  serializePath,
  tileEdges,
} from "./geometry.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const STROKE_COLORS = Object.freeze({ red: "#d32f2f", blue: "#1976d2" });
const PREVIEW_STROKE_WIDTH = 0.045;

const editor = document.querySelector("#path-editor");
const editorPath = document.querySelector("#editor-path");
const tileGrid = document.querySelector("#tile-grid");
const clearButton = document.querySelector("#clear-button");
const drawStatus = document.querySelector("#draw-status");
const pathDataButton = document.querySelector("#path-data-button");
const pathDialog = document.querySelector("#path-dialog");
const pathData = document.querySelector("#path-data");
const importButton = document.querySelector("#import-button");
const copyButton = document.querySelector("#copy-button");
const dialogStatus = document.querySelector("#dialog-status");

const state = {
  rawPoints: [],
  activePointerId: null,
  framePending: false,
  normalizedPathData: "M 0 0 L 1 0",
  pathDataDirty: false,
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

function hexPoints() {
  return HEX_VERTICES.map((point) => `${point.x},${point.y}`).join(" ");
}

function createPreviews() {
  if (!tileGrid) {
    return;
  }
  tileGrid.replaceChildren();

  for (let tileType = 0; tileType < 8; tileType += 1) {
    const figure = document.createElement("figure");
    figure.className = "tile-preview";

    const svg = svgElement("svg", {
      viewBox: "-1.2425 -1.2425 2.485 2.485",
      role: "img",
      "aria-label": `Tile type ${tileType} preview`,
      preserveAspectRatio: "xMidYMid meet",
    });
    const defs = svgElement("defs");
    const sourceId = `tile-path-${tileType}`;
    const source = svgElement("path", {
      id: sourceId,
      d: state.normalizedPathData,
    });
    defs.append(source);
    svg.append(defs);

    svg.append(svgElement("polygon", {
      class: "preview-guide",
      points: hexPoints(),
    }));

    const edges = tileEdges(tileType);
    for (let direction = 0; direction < 6; direction += 1) {
      const label = edges[direction];
      const start = HEX_VERTICES[direction];
      const end = HEX_VERTICES[(direction + 1) % 6];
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
  const filtered = filterPoints(state.rawPoints, SAMPLE_DISTANCE);
  const oriented = orientPointsTowardA(filtered, POINT_A);
  return buildCompletedPath(oriented);
}

function render() {
  state.framePending = false;
  const path = currentPath();
  const normalized = normalizeEditorPath(path);
  const editorPathData = serializePath(path);
  state.normalizedPathData = serializePath(normalized);
  editorPath?.setAttribute("d", editorPathData);

  const viewBox = previewViewBox(normalized, { strokeWidth: PREVIEW_STROKE_WIDTH });
  for (const source of previewSources) {
    source.setAttribute("d", state.normalizedPathData);
  }
  for (const svg of previewSvgs) {
    svg.setAttribute("viewBox", viewBox);
  }
  if (pathDialog?.open && !state.pathDataDirty && pathData) {
    pathData.value = state.normalizedPathData;
  }
}

function scheduleRender() {
  if (state.framePending) {
    return;
  }
  state.framePending = true;
  requestAnimationFrame(render);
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
  if (!point) {
    return;
  }
  const previous = state.rawPoints[state.rawPoints.length - 1];
  if (!previous || previous.x !== point.x || previous.y !== point.y) {
    state.rawPoints.push(point);
  }
}

editor?.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) {
    return;
  }
  const point = editorPoint(event);
  if (!point) {
    return;
  }
  state.rawPoints = [point];
  state.activePointerId = event.pointerId;
  editor.setPointerCapture(event.pointerId);
  if (drawStatus) {
    drawStatus.value = "Drawing";
  }
  scheduleRender();
});

editor?.addEventListener("pointermove", (event) => {
  if (event.pointerId !== state.activePointerId) {
    return;
  }
  const events = typeof event.getCoalescedEvents === "function"
    ? event.getCoalescedEvents()
    : [event];
  for (const coalescedEvent of events) {
    appendMovePoint(coalescedEvent);
  }
  scheduleRender();
});

function finishPointer(event, keepFinalPoint) {
  if (event.pointerId !== state.activePointerId) {
    return;
  }
  if (keepFinalPoint) {
    appendFinalPoint(event);
  }
  if (editor?.hasPointerCapture(event.pointerId)) {
    editor.releasePointerCapture(event.pointerId);
  }
  state.activePointerId = null;
  if (drawStatus) {
    drawStatus.value = "Ready";
  }
  scheduleRender();
}

editor?.addEventListener("pointerup", (event) => finishPointer(event, true));
editor?.addEventListener("pointercancel", (event) => finishPointer(event, false));
editor?.addEventListener("lostpointercapture", (event) => {
  if (event.pointerId === state.activePointerId) {
    state.activePointerId = null;
    if (drawStatus) {
      drawStatus.value = "Ready";
    }
    scheduleRender();
  }
});

clearButton?.addEventListener("click", () => {
  state.rawPoints = [];
  if (drawStatus) {
    drawStatus.value = "Cleared";
  }
  scheduleRender();
});

function setDialogStatus(message, kind = "") {
  if (!dialogStatus) {
    return;
  }
  dialogStatus.value = message;
  dialogStatus.dataset.kind = kind;
}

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
  const points = [];
  for (let index = 0; index <= sampleCount; index += 1) {
    const sourcePoint = measurementPath.getPointAtLength(totalLength * index / sampleCount);
    points.push(mapPointBetweenBaselines(
      sourcePoint,
      sourceStart,
      sourceEnd,
      POINT_A,
      POINT_B,
    ));
  }
  return points;
}

importButton?.addEventListener("click", () => {
  if (!pathData || !pathDialog) {
    return;
  }
  try {
    state.rawPoints = importedPoints(pathData.value);
    state.pathDataDirty = false;
    if (drawStatus) {
      drawStatus.value = "Imported";
    }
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
