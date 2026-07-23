import {
    useCallback,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
    type MouseEvent as ReactMouseEvent,
    type PointerEvent as ReactPointerEvent,
} from "react";
import { renderBoardPreview } from "./board-preview.js";
import { PresetStrip } from "./components/PresetStrip.js";
import { TilePreviews } from "./components/TilePreviews.js";
import {
    POINT_A,
    POINT_B,
    SAMPLE_DISTANCE,
    buildCompletedPath,
    cloneNodes,
    closestCubicParameter,
    collapseHandle,
    deleteNode,
    filterPoints,
    isHandleCollapsed,
    mapPointBetweenBaselines,
    normalizeStudioRhombusAngleDegrees,
    moveAnchor,
    moveHandle,
    normalizeEditorPath,
    orientPointsTowardA,
    previewSystem,
    previewViewBox,
    reshapeSegment,
    rhombusEditorGuidePath,
    segmentFromNodes,
    serializePath,
    splitSegment,
    type Handle,
    type PathNode,
    type Point,
    type TileShape,
} from "./geometry.js";
import { parsePathDataToNodes } from "./path-data.js";
import {
    jigsawTessellationPresets,
    type JigsawTessellationPreset,
} from "./presets.js";
import {
    activeSnapshot,
    createStudioState,
    currentEditorPath,
    normalizedStudioPaths,
    studioPathsEqual,
    studioReducer,
    type EditableSnapshot,
    type StudioAction,
    type StudioColor,
    type StudioMode,
    type StudioState,
    type TessellationsStudioPaths,
} from "./studio-state.js";

export type { TessellationsStudioPaths } from "./studio-state.js";

export interface TessellationsStudioProps {
    readonly value: TessellationsStudioPaths;
    readonly onChange: (value: TessellationsStudioPaths) => void;
    readonly className?: string;
    readonly shape?: TileShape;
    readonly onShapeChange?: (shape: TileShape) => void;
    readonly rhombusAngleDegrees?: number;
    readonly onRhombusAngleDegreesChange?: (angle: number) => void;
}

type EditKind = "anchor" | Handle | "curve";

interface DrawInteraction {
    readonly kind: "draw";
    readonly pointerId: number;
    readonly pointerType: string;
    readonly before: EditableSnapshot;
    readonly rawPoints: Point[];
}

interface PathInteraction {
    readonly kind: EditKind;
    readonly pointerId: number;
    readonly pointerType: string;
    readonly before: EditableSnapshot;
    readonly nodeIndex: number;
    readonly segmentIndex: number;
    readonly t: number;
    readonly startPointer: Point;
    readonly startClient: Point;
    readonly startNodes: PathNode[];
    dragStarted: boolean;
}

type Interaction = DrawInteraction | PathInteraction;

interface PendingEdit {
    readonly value: EditableSnapshot;
    readonly status: string;
}

interface PreviewSnapshot {
    readonly shape: TileShape;
    readonly rhombusAngleDegrees?: number;
    readonly redPathData: string;
    readonly bluePathData?: string;
}

interface PreviewState {
    readonly snapshot: PreviewSnapshot | null;
    readonly seed: string | null;
    readonly svg: string | null;
    readonly status: string;
    readonly statusKind: string;
    readonly busy: boolean;
}

function previewSnapshotsEqual(
    left: PreviewSnapshot,
    right: PreviewSnapshot,
): boolean {
    return (
        left.shape === right.shape &&
        left.rhombusAngleDegrees === right.rhombusAngleDegrees &&
        left.redPathData === right.redPathData &&
        left.bluePathData === right.bluePathData
    );
}

const PREVIEW_STROKE_WIDTH = 0.02;
const DRAG_THRESHOLD_PX = 3;
const DOUBLE_TAP_DELAY_MS = 350;
const DOUBLE_TAP_DISTANCE_PX = 22;

export function TessellationsStudio({
    value,
    onChange,
    className,
    shape: controlledShape,
    onShapeChange,
    rhombusAngleDegrees: controlledRhombusAngleDegrees,
    onRhombusAngleDegreesChange,
}: TessellationsStudioProps) {
    const initialState = useMemo(() => createStudioState(value), []);
    const [state, setState] = useState(initialState);
    const stateRef = useRef(state);
    const lastEmittedRef = useRef<TessellationsStudioPaths | null>(null);
    const mountedRef = useRef(false);
    const editorRef = useRef<SVGSVGElement>(null);
    const pathDialogRef = useRef<HTMLDialogElement>(null);
    const previewDialogRef = useRef<HTMLDialogElement>(null);
    const measurementPathRef = useRef<SVGPathElement>(null);
    const interactionRef = useRef<Interaction | null>(null);
    const pendingEditRef = useRef<PendingEdit | null>(null);
    const animationFrameRef = useRef<number | null>(null);
    const lastTouchTapRef = useRef<{
        time: number;
        x: number;
        y: number;
        segmentIndex: number;
    } | null>(null);
    const suppressDoubleClickUntilRef = useRef(0);
    const modifierDeleteTimeRef = useRef(0);
    const [pathDraft, setPathDraft] = useState("");
    const [pathDraftDirty, setPathDraftDirty] = useState(false);
    const [dialogStatus, setDialogStatus] = useState({ message: "", kind: "" });
    const [preview, setPreview] = useState<PreviewState>({
        snapshot: null,
        seed: null,
        svg: null,
        status: "",
        statusKind: "",
        busy: false,
    });
    const pathDialogId = useId();
    const previewDialogId = useId();

    const applyAction = useCallback(
        (action: StudioAction, emit = false): StudioState => {
            const next = studioReducer(stateRef.current, action);
            stateRef.current = next;
            setState(next);
            if (emit) {
                const nextValue = normalizedStudioPaths(next);
                lastEmittedRef.current = nextValue;
                onChange(nextValue);
            }
            return next;
        },
        [onChange],
    );

    useEffect(() => {
        if (!mountedRef.current) {
            mountedRef.current = true;
            return;
        }
        if (
            lastEmittedRef.current !== null &&
            studioPathsEqual(value, lastEmittedRef.current)
        ) {
            lastEmittedRef.current = null;
            return;
        }
        const next = studioReducer(stateRef.current, {
            type: "external-value",
            value,
        });
        stateRef.current = next;
        setState(next);
    }, [value.red, value.blue]);

    useEffect(
        () => () => {
            if (animationFrameRef.current !== null) {
                cancelAnimationFrame(animationFrameRef.current);
            }
        },
        [],
    );

    const resolvedShape = controlledShape ?? state.shape;
    const resolvedRhombusAngleDegrees = normalizeStudioRhombusAngleDegrees(
        controlledRhombusAngleDegrees ?? state.rhombusAngleDegrees,
    );
    const activePath = currentEditorPath(state);
    const redPath = currentEditorPath(state, "red");
    const bluePath = currentEditorPath(state, "blue");
    const normalizedRed = normalizeEditorPath(redPath);
    const normalizedBlue = normalizeEditorPath(bluePath);
    const normalizedRedData = serializePath(normalizedRed);
    const normalizedBlueData = serializePath(normalizedBlue);
    const normalizedPaths = normalizedStudioPaths(state);
    const system = previewSystem(resolvedShape, resolvedRhombusAngleDegrees);
    const tileViewBox = previewViewBox(normalizedRed, {
        bluePath: normalizedBlue,
        strokeWidth: PREVIEW_STROKE_WIDTH,
        system,
    });
    const editorNodes =
        state.mode === "path"
            ? parsePathDataToNodes(serializePath(activePath))
            : [];
    const editorGuide =
        resolvedShape === "rhombus"
            ? rhombusEditorGuidePath(resolvedRhombusAngleDegrees)
            : resolvedShape === "square"
              ? "M 40 210 L 160 90 L 280 210 L 160 330 Z"
              : "M 40 210 L 160 2.153903 L 280 210 L 160 417.846097 Z";
    const history = state.histories[state.activeColor][state.mode];
    const classes = ["tessellations-studio", className]
        .filter(Boolean)
        .join(" ");
    const latestPreviewSnapshot: PreviewSnapshot = {
        shape: resolvedShape,
        ...(resolvedShape === "rhombus"
            ? { rhombusAngleDegrees: resolvedRhombusAngleDegrees }
            : {}),
        redPathData: normalizedPaths.red,
        ...(normalizedPaths.blue === undefined
            ? {}
            : { bluePathData: normalizedPaths.blue }),
    };

    useEffect(() => {
        if (
            preview.snapshot === null ||
            previewDialogRef.current?.open !== true ||
            previewSnapshotsEqual(preview.snapshot, latestPreviewSnapshot)
        )
            return;
        generatePreview(latestPreviewSnapshot, preview.seed ?? undefined);
    }, [
        resolvedShape,
        resolvedRhombusAngleDegrees,
        normalizedPaths.red,
        normalizedPaths.blue,
        preview.snapshot,
        preview.seed,
    ]);

    function resolvedActiveNodes(): PathNode[] {
        return parsePathDataToNodes(
            serializePath(currentEditorPath(stateRef.current)),
        );
    }

    function editorPoint(event: {
        clientX: number;
        clientY: number;
    }): Point | null {
        const matrix = editorRef.current?.getScreenCTM();
        if (matrix === null || matrix === undefined) return null;
        const point = new DOMPoint(
            event.clientX,
            event.clientY,
        ).matrixTransform(matrix.inverse());
        return Number.isFinite(point.x) && Number.isFinite(point.y)
            ? { x: point.x, y: point.y }
            : null;
    }

    function editTarget(target: EventTarget | null): Element | null {
        const element =
            target instanceof Element
                ? target.closest("[data-edit-kind]")
                : null;
        return element !== null && editorRef.current?.contains(element)
            ? element
            : null;
    }

    function editTargetAtPoint(event: {
        target: EventTarget | null;
        clientX: number;
        clientY: number;
    }) {
        const direct = editTarget(event.target);
        if (direct !== null) return direct;
        return editTarget(
            document.elementFromPoint(event.clientX, event.clientY),
        );
    }

    function replacePending() {
        const pending = pendingEditRef.current;
        pendingEditRef.current = null;
        if (animationFrameRef.current !== null) {
            cancelAnimationFrame(animationFrameRef.current);
            animationFrameRef.current = null;
        }
        if (pending !== null) {
            applyAction({ type: "replace-active", value: pending.value });
            applyAction({ type: "set-status", status: pending.status });
        }
    }

    function scheduleEdit(value: EditableSnapshot, status: string) {
        pendingEditRef.current = { value, status };
        if (animationFrameRef.current === null) {
            animationFrameRef.current = requestAnimationFrame(() => {
                animationFrameRef.current = null;
                replacePending();
            });
        }
    }

    function releasePointer(interaction: Interaction) {
        if (editorRef.current?.hasPointerCapture(interaction.pointerId)) {
            editorRef.current.releasePointerCapture(interaction.pointerId);
        }
    }

    function cancelInteraction() {
        const interaction = interactionRef.current;
        if (interaction === null) return;
        interactionRef.current = null;
        pendingEditRef.current = null;
        if (animationFrameRef.current !== null) {
            cancelAnimationFrame(animationFrameRef.current);
            animationFrameRef.current = null;
        }
        applyAction({ type: "replace-active", value: interaction.before });
        releasePointer(interaction);
    }

    function switchMode(mode: StudioMode) {
        cancelInteraction();
        const before = normalizedStudioPaths(stateRef.current);
        const next = applyAction({ type: "switch-mode", mode });
        const after = normalizedStudioPaths(next);
        if (!studioPathsEqual(before, after)) {
            lastEmittedRef.current = after;
            onChange(after);
        }
    }

    function switchColor(color: StudioColor) {
        cancelInteraction();
        applyAction({ type: "switch-color", color });
    }

    function switchShape(shape: TileShape) {
        cancelInteraction();
        if (controlledShape === undefined) {
            applyAction({ type: "switch-shape", shape });
        }
        onShapeChange?.(shape);
    }

    function setRhombusAngle(rawValue: string) {
        const angle = normalizeStudioRhombusAngleDegrees(Number(rawValue));
        cancelInteraction();
        if (controlledRhombusAngleDegrees === undefined) {
            applyAction({ type: "set-rhombus-angle", angle });
        }
        onRhombusAngleDegreesChange?.(angle);
    }

    function loadPreset(preset: JigsawTessellationPreset) {
        cancelInteraction();
        const next = applyAction({
            type: "load-preset",
            value: preset.paths,
            label: preset.label,
        });
        const nextValue = normalizedStudioPaths(next);
        lastEmittedRef.current = nextValue;
        onChange(nextValue);
    }

    function deleteTarget(target: Element | null): boolean {
        const kind = target?.getAttribute("data-edit-kind");
        const before = activeSnapshot(stateRef.current);
        const nodes = resolvedActiveNodes();
        try {
            if (kind === "anchor") {
                applyAction({
                    type: "replace-active",
                    value: {
                        mode: "path",
                        nodes: deleteNode(
                            nodes,
                            Number(target?.getAttribute("data-node-index")),
                        ),
                    },
                });
                applyAction({ type: "set-status", status: "Point deleted" });
            } else if (kind === "incoming" || kind === "outgoing") {
                applyAction({
                    type: "replace-active",
                    value: {
                        mode: "path",
                        nodes: collapseHandle(
                            nodes,
                            Number(target?.getAttribute("data-node-index")),
                            kind,
                        ),
                    },
                });
                applyAction({ type: "set-status", status: "Control deleted" });
            } else {
                return false;
            }
        } catch {
            return false;
        }
        modifierDeleteTimeRef.current = performance.now();
        applyAction({ type: "commit", before }, true);
        return true;
    }

    function beginPointer(event: ReactPointerEvent<SVGSVGElement>) {
        if (
            !event.isPrimary ||
            (event.pointerType === "mouse" && event.button !== 0)
        )
            return;
        if (
            event.pointerType === "touch" &&
            !stateRef.current.touchControlsAvailable
        ) {
            applyAction({ type: "set-touch-controls", available: true });
        }
        const point = editorPoint(event);
        if (point === null) return;
        if (stateRef.current.mode === "draw") {
            const interaction: DrawInteraction = {
                kind: "draw",
                pointerId: event.pointerId,
                pointerType: event.pointerType,
                before: activeSnapshot(stateRef.current),
                rawPoints: [point],
            };
            interactionRef.current = interaction;
            editorRef.current?.setPointerCapture(event.pointerId);
            applyAction({ type: "set-status", status: "Drawing" });
            return;
        }

        const target = editTargetAtPoint(event);
        if (stateRef.current.deleteMode && event.pointerType === "touch") {
            if (deleteTarget(target)) event.preventDefault();
            return;
        }
        if ((event.metaKey || event.ctrlKey) && deleteTarget(target)) {
            event.preventDefault();
            return;
        }
        const kind = target?.getAttribute("data-edit-kind") as EditKind | null;
        if (kind === null) return;
        const nodes = resolvedActiveNodes();
        const segmentIndex = Number(target?.getAttribute("data-segment-index"));
        const nodeIndex = Number(target?.getAttribute("data-node-index"));
        const t =
            kind === "curve"
                ? closestCubicParameter(
                      segmentFromNodes(nodes, segmentIndex),
                      point,
                  )
                : 0;
        interactionRef.current = {
            kind,
            pointerId: event.pointerId,
            pointerType: event.pointerType,
            before: activeSnapshot(stateRef.current),
            nodeIndex,
            segmentIndex,
            t,
            startPointer: point,
            startClient: { x: event.clientX, y: event.clientY },
            startNodes: cloneNodes(nodes),
            dragStarted: false,
        };
        editorRef.current?.setPointerCapture(event.pointerId);
    }

    function appendDrawPoint(
        interaction: DrawInteraction,
        event: { clientX: number; clientY: number },
    ) {
        const point = editorPoint(event);
        if (point === null) return;
        const previous = interaction.rawPoints.at(-1);
        if (
            previous === undefined ||
            Math.hypot(point.x - previous.x, point.y - previous.y) >=
                SAMPLE_DISTANCE
        ) {
            interaction.rawPoints.push(point);
        }
    }

    function updatePointer(event: ReactPointerEvent<SVGSVGElement>) {
        const interaction = interactionRef.current;
        if (interaction === null || event.pointerId !== interaction.pointerId)
            return;
        if (interaction.kind === "draw") {
            const events =
                typeof event.nativeEvent.getCoalescedEvents === "function"
                    ? event.nativeEvent.getCoalescedEvents()
                    : [event.nativeEvent];
            for (const coalesced of events)
                appendDrawPoint(interaction, coalesced);
            const points = orientPointsTowardA(
                filterPoints(interaction.rawPoints, SAMPLE_DISTANCE),
                POINT_A,
            );
            scheduleEdit(
                { mode: "draw", path: buildCompletedPath(points) },
                "Drawing",
            );
            return;
        }

        const point = editorPoint(event);
        if (point === null) return;
        if (!interaction.dragStarted) {
            const distance = Math.hypot(
                event.clientX - interaction.startClient.x,
                event.clientY - interaction.startClient.y,
            );
            if (distance < DRAG_THRESHOLD_PX) return;
            interaction.dragStarted = true;
        }
        const delta = {
            x: point.x - interaction.startPointer.x,
            y: point.y - interaction.startPointer.y,
        };
        try {
            let nodes: PathNode[];
            let status: string;
            if (interaction.kind === "anchor") {
                nodes = moveAnchor(
                    interaction.startNodes,
                    interaction.nodeIndex,
                    delta,
                );
                status = "Moving point";
            } else if (
                interaction.kind === "incoming" ||
                interaction.kind === "outgoing"
            ) {
                const original =
                    interaction.startNodes[interaction.nodeIndex]![
                        interaction.kind
                    ];
                nodes = moveHandle(
                    interaction.startNodes,
                    interaction.nodeIndex,
                    interaction.kind,
                    {
                        x: original.x + delta.x,
                        y: original.y + delta.y,
                    },
                );
                status = "Moving control";
            } else {
                nodes = reshapeSegment(
                    interaction.startNodes,
                    interaction.segmentIndex,
                    interaction.t,
                    delta,
                );
                status = "Reshaping curve";
            }
            scheduleEdit({ mode: "path", nodes }, status);
        } catch (error) {
            if (error instanceof RangeError) {
                scheduleEdit(
                    { mode: "path", nodes: cloneNodes(interaction.startNodes) },
                    "Move closer to the curve center",
                );
            } else {
                throw error;
            }
        }
    }

    function insertAtEvent(
        event: { clientX: number; clientY: number },
        segmentIndex: number,
    ): boolean {
        const point = editorPoint(event);
        if (point === null || !Number.isInteger(segmentIndex)) return false;
        const nodes = resolvedActiveNodes();
        const t = closestCubicParameter(
            segmentFromNodes(nodes, segmentIndex),
            point,
        );
        const before = activeSnapshot(stateRef.current);
        try {
            applyAction({
                type: "replace-active",
                value: {
                    mode: "path",
                    nodes: splitSegment(nodes, segmentIndex, t),
                },
            });
        } catch {
            return false;
        }
        applyAction({ type: "set-status", status: "Point added" });
        applyAction({ type: "commit", before }, true);
        return true;
    }

    function finishPointer(
        event: ReactPointerEvent<SVGSVGElement>,
        cancelled: boolean,
    ) {
        const interaction = interactionRef.current;
        if (interaction === null || event.pointerId !== interaction.pointerId)
            return;
        interactionRef.current = null;
        if (interaction.kind === "draw" && !cancelled) {
            appendDrawPoint(interaction, event);
            const points = orientPointsTowardA(
                filterPoints(interaction.rawPoints, SAMPLE_DISTANCE),
                POINT_A,
            );
            pendingEditRef.current = {
                value: { mode: "draw", path: buildCompletedPath(points) },
                status: "Drawing",
            };
        }
        replacePending();
        if (cancelled) {
            applyAction({ type: "replace-active", value: interaction.before });
        } else if (interaction.kind === "draw" || interaction.dragStarted) {
            applyAction({ type: "commit", before: interaction.before }, true);
        } else if (
            interaction.pointerType === "touch" &&
            interaction.kind === "curve" &&
            !stateRef.current.deleteMode
        ) {
            const now = performance.now();
            const prior = lastTouchTapRef.current;
            const doubleTap =
                prior !== null &&
                prior.segmentIndex === interaction.segmentIndex &&
                now - prior.time <= DOUBLE_TAP_DELAY_MS &&
                Math.hypot(event.clientX - prior.x, event.clientY - prior.y) <=
                    DOUBLE_TAP_DISTANCE_PX;
            if (doubleTap && insertAtEvent(event, interaction.segmentIndex)) {
                lastTouchTapRef.current = null;
                suppressDoubleClickUntilRef.current = now + 500;
            } else {
                lastTouchTapRef.current = {
                    time: now,
                    x: event.clientX,
                    y: event.clientY,
                    segmentIndex: interaction.segmentIndex,
                };
            }
        }
        releasePointer(interaction);
        applyAction({
            type: "set-status",
            status: cancelled ? "Cancelled" : "Ready",
        });
    }

    function handleDoubleClick(event: ReactMouseEvent<SVGSVGElement>) {
        if (
            stateRef.current.mode !== "path" ||
            stateRef.current.deleteMode ||
            performance.now() < suppressDoubleClickUntilRef.current
        )
            return;
        const target = editTargetAtPoint(event);
        if (
            target?.getAttribute("data-edit-kind") === "curve" &&
            insertAtEvent(
                event,
                Number(target.getAttribute("data-segment-index")),
            )
        ) {
            event.preventDefault();
        }
    }

    useEffect(() => {
        function keyDown(event: KeyboardEvent) {
            if (
                !(event.metaKey || event.ctrlKey) ||
                event.key.toLowerCase() !== "z"
            )
                return;
            if (
                event.target instanceof HTMLTextAreaElement ||
                event.target instanceof HTMLInputElement
            )
                return;
            event.preventDefault();
            applyAction({ type: event.shiftKey ? "redo" : "undo" }, true);
        }
        document.addEventListener("keydown", keyDown);
        return () => document.removeEventListener("keydown", keyDown);
    }, [applyAction]);

    function openPathDialog() {
        setPathDraft(
            serializePath(
                normalizeEditorPath(currentEditorPath(stateRef.current)),
            ),
        );
        setPathDraftDirty(false);
        setDialogStatus({ message: "", kind: "" });
        pathDialogRef.current?.showModal();
        requestAnimationFrame(() => {
            const textarea = pathDialogRef.current?.querySelector("textarea");
            textarea?.focus();
            textarea?.select();
        });
    }

    async function copyPathData() {
        try {
            if (navigator.clipboard?.writeText === undefined)
                throw new Error("Clipboard unavailable");
            await navigator.clipboard.writeText(pathDraft);
            setDialogStatus({ message: "Copied path data.", kind: "success" });
        } catch {
            const textarea = pathDialogRef.current?.querySelector("textarea");
            textarea?.focus();
            textarea?.select();
            setDialogStatus({
                message:
                    "Clipboard unavailable. The path data is selected for manual copy.",
                kind: "error",
            });
        }
    }

    function importedPoints(pathValue: string): Point[] {
        const candidate = pathValue.trim();
        if (candidate.length === 0)
            throw new Error("Enter SVG path data to import.");
        if ((candidate.match(/[Mm]/g)?.length ?? 0) !== 1) {
            throw new Error("Import one continuous SVG subpath.");
        }
        const path = measurementPathRef.current;
        if (path === null)
            throw new Error("The SVG path sampler is unavailable.");
        path.removeAttribute("d");
        path.setAttribute("d", candidate);
        let totalLength: number;
        try {
            totalLength = path.getTotalLength();
        } catch {
            throw new Error("The browser could not parse this SVG path.");
        }
        if (!Number.isFinite(totalLength) || totalLength <= 0) {
            throw new Error("The imported path must have a non-zero length.");
        }
        const sourceStart = path.getPointAtLength(0);
        const sourceEnd = path.getPointAtLength(totalLength);
        if (
            Math.hypot(
                sourceEnd.x - sourceStart.x,
                sourceEnd.y - sourceStart.y,
            ) <= 1e-8
        ) {
            throw new Error(
                "The imported path must have distinct start and end points.",
            );
        }
        const sampleCount = Math.min(
            500,
            Math.max(24, Math.ceil(totalLength / 2)),
        );
        return Array.from({ length: sampleCount + 1 }, (_, index) => {
            const point = path.getPointAtLength(
                (totalLength * index) / sampleCount,
            );
            return mapPointBetweenBaselines(
                point,
                sourceStart,
                sourceEnd,
                POINT_A,
                POINT_B,
            );
        });
    }

    function importPathData() {
        const before = activeSnapshot(stateRef.current);
        try {
            const next: EditableSnapshot =
                stateRef.current.mode === "path"
                    ? { mode: "path", nodes: parsePathDataToNodes(pathDraft) }
                    : {
                          mode: "draw",
                          path: buildCompletedPath(
                              orientPointsTowardA(
                                  filterPoints(
                                      importedPoints(pathDraft),
                                      SAMPLE_DISTANCE,
                                  ),
                                  POINT_A,
                              ),
                          ),
                      };
            applyAction({ type: "replace-active", value: next });
            applyAction({ type: "commit", before }, true);
            applyAction({ type: "set-status", status: "Imported" });
            setPathDraftDirty(false);
            pathDialogRef.current?.close();
        } catch (error) {
            setDialogStatus({
                message:
                    error instanceof Error
                        ? error.message
                        : "Unable to import this path.",
                kind: "error",
            });
        }
    }

    function generatePreview(snapshot: PreviewSnapshot, seed?: string) {
        setPreview((current) => ({
            ...current,
            snapshot,
            busy: true,
            status: "",
            statusKind: "",
        }));
        try {
            const result = renderBoardPreview({
                shape: snapshot.shape,
                ...(snapshot.rhombusAngleDegrees === undefined
                    ? {}
                    : { rhombusAngleDegrees: snapshot.rhombusAngleDegrees }),
                redPathData: snapshot.redPathData,
                ...(snapshot.bluePathData === undefined
                    ? {}
                    : { bluePathData: snapshot.bluePathData }),
                ...(seed === undefined ? {} : { seed }),
            });
            if (result.status !== "solved" || result.svg === undefined) {
                setPreview({
                    snapshot,
                    seed: result.seed,
                    svg: null,
                    status: `Unable to generate preview (${result.status}).`,
                    statusKind: "error",
                    busy: false,
                });
                return;
            }
            setPreview({
                snapshot,
                seed: result.seed,
                svg: result.svg,
                status: "Preview ready.",
                statusKind: "success",
                busy: false,
            });
        } catch (error) {
            console.error("Board preview failed", error);
            setPreview({
                snapshot,
                seed: null,
                svg: null,
                status: "Unable to render the board preview.",
                statusKind: "error",
                busy: false,
            });
        }
    }

    function openBoardPreview() {
        previewDialogRef.current?.showModal();
        generatePreview(latestPreviewSnapshot, preview.seed ?? undefined);
    }

    function downloadBoardPreview() {
        if (preview.svg === null || preview.snapshot === null) return;
        const blob = new Blob([preview.svg], {
            type: "image/svg+xml;charset=utf-8",
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `tessellations-${preview.snapshot.shape}-10x10.svg`;
        link.hidden = true;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 0);
    }

    return (
        <div className={classes}>
            <main className="app-shell">
                <header className="toolbar">
                    <div>
                        <h1>Tessellations Path Studio</h1>
                        <p className="toolbar-subtitle">
                            Fundamental edge path
                        </p>
                    </div>
                    <div className="toolbar-controls">
                        <SegmentedControl
                            label="Tile shape"
                            value={resolvedShape}
                            options={["hex", "square", "rhombus"]}
                            onChange={(shape) => switchShape(shape)}
                        />
                        <SegmentedControl
                            label="Editing mode"
                            value={state.mode}
                            options={["path", "draw"]}
                            onChange={(mode) => switchMode(mode)}
                        />
                        <div
                            className="toolbar-actions"
                            aria-label="Path actions"
                        >
                            <button
                                className="icon-button compact-icon-button"
                                type="button"
                                aria-label="Undo"
                                title="Undo"
                                disabled={history.past.length === 0}
                                onClick={() =>
                                    applyAction({ type: "undo" }, true)
                                }
                            >
                                {"\u21b6"}
                            </button>
                            <button
                                className="icon-button compact-icon-button"
                                type="button"
                                aria-label="Redo"
                                title="Redo"
                                disabled={history.future.length === 0}
                                onClick={() =>
                                    applyAction({ type: "redo" }, true)
                                }
                            >
                                {"\u21b7"}
                            </button>
                            {state.mode === "path" &&
                            state.touchControlsAvailable ? (
                                <button
                                    className="button delete-mode-button"
                                    type="button"
                                    aria-pressed={state.deleteMode}
                                    onClick={() =>
                                        applyAction({
                                            type: "toggle-delete-mode",
                                        })
                                    }
                                >
                                    Delete
                                </button>
                            ) : null}
                            <button
                                className="button button-secondary"
                                type="button"
                                aria-haspopup="dialog"
                                aria-controls={pathDialogId}
                                onClick={openPathDialog}
                            >
                                Path data
                            </button>
                            <button
                                className="button button-secondary"
                                type="button"
                                aria-haspopup="dialog"
                                aria-controls={previewDialogId}
                                onClick={openBoardPreview}
                            >
                                Preview
                            </button>
                            <button
                                className="button button-primary"
                                type="button"
                                onClick={() =>
                                    applyAction({ type: "clear" }, true)
                                }
                            >
                                Clear
                            </button>
                        </div>
                    </div>
                </header>

                <section
                    className="workspace"
                    aria-label="Path drawing workspace"
                >
                    <div className="editor-region">
                        <div className="section-heading">
                            <div className="editor-heading-controls">
                                <h2>
                                    {state.mode === "path" ? "Edit" : "Draw"}{" "}
                                    {state.activeColor} path
                                </h2>
                                <SegmentedControl
                                    label="Edge side"
                                    value={state.activeColor}
                                    options={["red", "blue"]}
                                    className="side-control"
                                    onChange={switchColor}
                                />
                            </div>
                            <output className="draw-status" aria-live="polite">
                                {state.status}
                            </output>
                        </div>
                        <svg
                            ref={editorRef}
                            className={`path-editor mode-${state.mode}${state.deleteMode ? " mode-delete" : ""}`}
                            data-active-color={state.activeColor}
                            viewBox="0 0 320 420"
                            tabIndex={0}
                            role="img"
                            aria-label={`Edit ${state.activeColor} fundamental path`}
                            onPointerDown={beginPointer}
                            onPointerMove={updatePointer}
                            onPointerUp={(event) => finishPointer(event, false)}
                            onPointerCancel={(event) =>
                                finishPointer(event, true)
                            }
                            onLostPointerCapture={(event) => {
                                if (
                                    interactionRef.current?.pointerId ===
                                    event.pointerId
                                ) {
                                    finishPointer(event, true);
                                }
                            }}
                            onDoubleClick={handleDoubleClick}
                            onContextMenu={(event) => {
                                if (
                                    performance.now() -
                                        modifierDeleteTimeRef.current <
                                    500
                                ) {
                                    event.preventDefault();
                                }
                            }}
                        >
                            <rect
                                className="editor-hit-area"
                                x="0"
                                y="0"
                                width="320"
                                height="420"
                            />
                            <path className="editor-bounds" d={editorGuide} />
                            <line
                                className="editor-baseline"
                                x1="40"
                                y1="210"
                                x2="280"
                                y2="210"
                            />
                            <path
                                className="editor-path"
                                d={serializePath(activePath)}
                            />
                            {state.mode === "path" ? (
                                <EditorOverlays nodes={editorNodes} />
                            ) : null}
                            <g
                                className="endpoint endpoint-a"
                                aria-hidden="true"
                            >
                                <circle cx="40" cy="210" r="6" />
                                <text x="40" y="191">
                                    A
                                </text>
                            </g>
                            <g
                                className="endpoint endpoint-b"
                                aria-hidden="true"
                            >
                                <circle cx="280" cy="210" r="6" />
                                <text x="280" y="191">
                                    B
                                </text>
                            </g>
                        </svg>
                        {jigsawTessellationPresets[resolvedShape]?.length ? (
                            <PresetStrip
                                presets={
                                    jigsawTessellationPresets[resolvedShape]
                                }
                                shape={resolvedShape}
                                rhombusAngleDegrees={
                                    resolvedRhombusAngleDegrees
                                }
                                onLoad={loadPreset}
                            />
                        ) : null}
                    </div>

                    <section
                        className="preview-region"
                        aria-labelledby={`${previewDialogId}-tiles`}
                    >
                        <div className="section-heading">
                            <h2 id={`${previewDialogId}-tiles`}>Tile types</h2>
                            <div className="preview-heading-controls">
                                {resolvedShape === "rhombus" ? (
                                    <div className="angle-control">
                                        <label
                                            htmlFor={`${previewDialogId}-angle-range`}
                                        >
                                            Angle
                                        </label>
                                        <input
                                            id={`${previewDialogId}-angle-range`}
                                            type="range"
                                            min="1"
                                            max="179"
                                            step="0.5"
                                            value={resolvedRhombusAngleDegrees}
                                            onChange={(event) =>
                                                setRhombusAngle(
                                                    event.currentTarget.value,
                                                )
                                            }
                                        />
                                        <input
                                            className="angle-number"
                                            type="number"
                                            min="1"
                                            max="179"
                                            step="any"
                                            value={resolvedRhombusAngleDegrees}
                                            aria-label="Rhombus angle in degrees"
                                            onChange={(event) => {
                                                if (
                                                    event.currentTarget
                                                        .value !== ""
                                                ) {
                                                    setRhombusAngle(
                                                        event.currentTarget
                                                            .value,
                                                    );
                                                }
                                            }}
                                        />
                                        <span aria-hidden="true">&deg;</span>
                                    </div>
                                ) : null}
                                <span className="preview-mode">Rotation 0</span>
                            </div>
                        </div>
                        <TilePreviews
                            shape={resolvedShape}
                            rhombusAngleDegrees={resolvedRhombusAngleDegrees}
                            redPathData={normalizedRedData}
                            bluePathData={normalizedBlueData}
                            viewBox={tileViewBox}
                        />
                    </section>
                </section>
            </main>

            <dialog
                ref={pathDialogRef}
                id={pathDialogId}
                className="path-dialog"
                aria-labelledby={`${pathDialogId}-title`}
                onClose={() => {
                    setPathDraftDirty(false);
                    setDialogStatus({ message: "", kind: "" });
                }}
            >
                <div className="dialog-frame">
                    <div className="dialog-heading">
                        <h2 id={`${pathDialogId}-title`}>
                            {capitalize(state.activeColor)} path data
                        </h2>
                        <button
                            className="icon-button"
                            type="button"
                            aria-label="Close path data"
                            title="Close"
                            onClick={() => pathDialogRef.current?.close()}
                        >
                            &times;
                        </button>
                    </div>
                    <label htmlFor={`${pathDialogId}-data`}>
                        Normalized {state.activeColor} SVG path
                    </label>
                    <textarea
                        id={`${pathDialogId}-data`}
                        rows={8}
                        spellCheck={false}
                        autoCapitalize="off"
                        data-dirty={pathDraftDirty}
                        value={pathDraft}
                        onChange={(event) => {
                            setPathDraft(event.currentTarget.value);
                            setPathDraftDirty(true);
                            setDialogStatus({ message: "", kind: "" });
                        }}
                    />
                    <p className="dialog-note">
                        {state.mode === "path"
                            ? `${capitalize(state.activeColor)} path mode imports editable M, L, Q, and C commands exactly.`
                            : `${capitalize(state.activeColor)} draw mode samples browser-supported SVG path data into a freehand path.`}
                    </p>
                    <output
                        className="dialog-status"
                        data-kind={dialogStatus.kind}
                        aria-live="polite"
                    >
                        {dialogStatus.message}
                    </output>
                    <div className="dialog-actions">
                        <button
                            className="button button-secondary"
                            type="button"
                            onClick={copyPathData}
                        >
                            Copy
                        </button>
                        <button
                            className="button button-primary"
                            type="button"
                            onClick={importPathData}
                        >
                            Import
                        </button>
                    </div>
                </div>
            </dialog>

            <dialog
                ref={previewDialogRef}
                id={previewDialogId}
                className="preview-dialog"
                aria-labelledby={`${previewDialogId}-title`}
                onClose={() =>
                    setPreview((current) => ({
                        ...current,
                        snapshot: null,
                        busy: false,
                        status: "",
                        statusKind: "",
                    }))
                }
            >
                <div className="dialog-frame preview-dialog-frame">
                    <div className="dialog-heading">
                        <h2 id={`${previewDialogId}-title`}>10 x 10 preview</h2>
                        <button
                            className="icon-button"
                            type="button"
                            aria-label="Close board preview"
                            title="Close"
                            onClick={() => previewDialogRef.current?.close()}
                        >
                            &times;
                        </button>
                    </div>
                    <div className="preview-meta">
                        <span>Seed</span>
                        <output>{preview.seed ?? "Not generated"}</output>
                    </div>
                    <output
                        className="dialog-status preview-status"
                        data-kind={preview.statusKind}
                        aria-live="polite"
                    >
                        {preview.status}
                    </output>
                    <div
                        className="board-preview-surface"
                        role="img"
                        aria-label="Generated 10 by 10 Tessellations board"
                        aria-busy={preview.busy}
                        dangerouslySetInnerHTML={
                            preview.svg === null
                                ? undefined
                                : { __html: preview.svg }
                        }
                    />
                    <div className="dialog-actions preview-dialog-actions">
                        <button
                            className="button button-secondary"
                            type="button"
                            disabled={preview.busy || preview.snapshot === null}
                            onClick={() =>
                                generatePreview(latestPreviewSnapshot)
                            }
                        >
                            Regenerate
                        </button>
                        <button
                            className="button button-primary"
                            type="button"
                            disabled={preview.busy || preview.svg === null}
                            onClick={downloadBoardPreview}
                        >
                            Download SVG
                        </button>
                    </div>
                </div>
            </dialog>

            <svg className="measurement-svg" aria-hidden="true">
                <path ref={measurementPathRef} />
            </svg>
        </div>
    );
}

function EditorOverlays({ nodes }: { readonly nodes: PathNode[] }) {
    return (
        <>
            <g className="segment-hit-layer">
                {nodes.slice(0, -1).map((_, segmentIndex) => (
                    <path
                        key={segmentIndex}
                        className="segment-hit"
                        d={serializePath({
                            start: segmentFromNodes(nodes, segmentIndex).start,
                            commands: [
                                {
                                    kind: "cubic",
                                    ...segmentFromNodes(nodes, segmentIndex),
                                },
                            ],
                        })}
                        data-edit-kind="curve"
                        data-segment-index={segmentIndex}
                    />
                ))}
            </g>
            <g className="handle-line-layer" aria-hidden="true">
                {nodes.flatMap((node, nodeIndex) =>
                    (["incoming", "outgoing"] as const)
                        .filter((handle) => !isHandleCollapsed(node, handle))
                        .map((handle) => (
                            <line
                                key={`${nodeIndex}-${handle}`}
                                className="handle-line"
                                x1={node.anchor.x}
                                y1={node.anchor.y}
                                x2={node[handle].x}
                                y2={node[handle].y}
                            />
                        )),
                )}
            </g>
            <g className="handle-layer">
                {nodes.flatMap((node, nodeIndex) =>
                    (["incoming", "outgoing"] as const)
                        .filter((handle) => !isHandleCollapsed(node, handle))
                        .map((handle) => (
                            <g key={`${nodeIndex}-${handle}`}>
                                <circle
                                    className="control-point"
                                    cx={node[handle].x}
                                    cy={node[handle].y}
                                    r="4"
                                    aria-hidden="true"
                                />
                                <circle
                                    className="control-hit"
                                    cx={node[handle].x}
                                    cy={node[handle].y}
                                    r="10"
                                    data-edit-kind={handle}
                                    data-node-index={nodeIndex}
                                />
                            </g>
                        )),
                )}
            </g>
            <g className="anchor-layer">
                {nodes.slice(1, -1).map((node, offset) => {
                    const nodeIndex = offset + 1;
                    return (
                        <g key={nodeIndex}>
                            <circle
                                className="anchor-point"
                                cx={node.anchor.x}
                                cy={node.anchor.y}
                                r="5"
                                aria-hidden="true"
                            />
                            <circle
                                className="anchor-hit"
                                cx={node.anchor.x}
                                cy={node.anchor.y}
                                r="11"
                                data-edit-kind="anchor"
                                data-node-index={nodeIndex}
                            />
                        </g>
                    );
                })}
            </g>
        </>
    );
}

function SegmentedControl<T extends string>({
    label,
    value,
    options,
    onChange,
    className,
}: {
    readonly label: string;
    readonly value: T;
    readonly options: readonly T[];
    readonly onChange: (value: T) => void;
    readonly className?: string;
}) {
    return (
        <div
            className={["mode-control", className].filter(Boolean).join(" ")}
            role="group"
            aria-label={label}
        >
            {options.map((option) => (
                <button
                    key={option}
                    className={`mode-button${className === "side-control" ? " side-button" : ""}`}
                    type="button"
                    aria-pressed={value === option}
                    data-value={option}
                    onClick={() => onChange(option)}
                >
                    {capitalize(option)}
                </button>
            ))}
        </div>
    );
}

function capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}
