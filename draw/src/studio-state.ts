import {
    DEFAULT_RHOMBUS_ANGLE_DEGREES,
    POINT_A,
    POINT_B,
    cloneNodes,
    clonePoint,
    createBaselineNodes,
    nodesToPath,
    normalizeEditorPath,
    reflectPathAcrossBaseline,
    serializePath,
    transformPath,
    type EditorPath,
    type PathNode,
    type TileShape,
} from './geometry.js';
import {parsePathDataToNodes} from './path-data.js';

export const BASELINE_PATH_DATA = 'M 0 0 C 0 0 1 0 1 0';

export type StudioMode = 'path' | 'draw';
export type StudioColor = 'red' | 'blue';

export interface TessellationsStudioPaths {
    readonly red: string;
    readonly blue?: string;
}

interface PathValue {
    readonly mode: 'path';
    readonly nodes: PathNode[] | null;
}

interface DrawValue {
    readonly mode: 'draw';
    readonly path: EditorPath | null;
}

export type EditableSnapshot = PathValue | DrawValue;

interface History {
    readonly past: EditableSnapshot[];
    readonly future: EditableSnapshot[];
}

interface ColorPaths {
    readonly path: PathNode[] | null;
    readonly draw: EditorPath | null;
}

export interface StudioState {
    readonly shape: TileShape;
    readonly rhombusAngleDegrees: number;
    readonly mode: StudioMode;
    readonly activeColor: StudioColor;
    readonly paths: Record<StudioColor, ColorPaths>;
    readonly histories: Record<StudioColor, Record<StudioMode, History>>;
    readonly deleteMode: boolean;
    readonly touchControlsAvailable: boolean;
    readonly status: string;
    readonly externalError: string | null;
}

export type StudioAction =
    | {readonly type: 'switch-mode'; readonly mode: StudioMode}
    | {readonly type: 'switch-color'; readonly color: StudioColor}
    | {readonly type: 'switch-shape'; readonly shape: TileShape}
    | {readonly type: 'set-rhombus-angle'; readonly angle: number}
    | {readonly type: 'set-status'; readonly status: string}
    | {readonly type: 'set-touch-controls'; readonly available: boolean}
    | {readonly type: 'toggle-delete-mode'}
    | {readonly type: 'replace-active'; readonly value: EditableSnapshot}
    | {readonly type: 'commit'; readonly before: EditableSnapshot}
    | {readonly type: 'clear'}
    | {readonly type: 'undo'}
    | {readonly type: 'redo'}
    | {
        readonly type: 'load-preset';
        readonly value: TessellationsStudioPaths;
        readonly label: string;
    }
    | {readonly type: 'external-value'; readonly value: TessellationsStudioPaths};

function emptyHistory(): History {
    return {past: [], future: []};
}

function emptyHistories(): StudioState['histories'] {
    return {
        red: {path: emptyHistory(), draw: emptyHistory()},
        blue: {path: emptyHistory(), draw: emptyHistory()},
    };
}

function cloneEditorPath(path: EditorPath): EditorPath {
    return transformPath(path, clonePoint);
}

export function cloneSnapshot(snapshot: EditableSnapshot): EditableSnapshot {
    return snapshot.mode === 'path'
        ? {mode: 'path', nodes: snapshot.nodes === null ? null : cloneNodes(snapshot.nodes)}
        : {mode: 'draw', path: snapshot.path === null ? null : cloneEditorPath(snapshot.path)};
}

function parsedPath(pathData: string): {nodes: PathNode[]; path: EditorPath} {
    const nodes = parsePathDataToNodes(pathData);
    return {nodes, path: nodesToPath(nodes)};
}

function pathsFromValue(value: TessellationsStudioPaths): {
    paths: StudioState['paths'];
    externalError: string | null;
} {
    let red;
    let redError: string | null = null;
    try {
        red = parsedPath(value.red);
    } catch {
        red = parsedPath(BASELINE_PATH_DATA);
        redError = 'The supplied red path is invalid; using the baseline.';
    }

    let blue: ReturnType<typeof parsedPath> | null = null;
    let blueError: string | null = null;
    if (value.blue !== undefined) {
        try {
            blue = parsedPath(value.blue);
        } catch {
            blueError = 'The supplied blue path is invalid; using the red mirror.';
        }
    }

    return {
        paths: {
            red: {path: red.nodes, draw: red.path},
            blue: blue === null ? {path: null, draw: null} : {path: blue.nodes, draw: blue.path},
        },
        externalError: redError ?? blueError,
    };
}

export function createStudioState(value: TessellationsStudioPaths): StudioState {
    const parsed = pathsFromValue(value);
    return {
        shape: 'hex',
        rhombusAngleDegrees: DEFAULT_RHOMBUS_ANGLE_DEGREES,
        mode: 'path',
        activeColor: 'red',
        paths: parsed.paths,
        histories: emptyHistories(),
        deleteMode: false,
        touchControlsAvailable: globalThis.matchMedia?.('(pointer: coarse)').matches ?? false,
        status: parsed.externalError ?? 'Ready',
        externalError: parsed.externalError,
    };
}

export function activeSnapshot(state: StudioState): EditableSnapshot {
    const value = state.paths[state.activeColor][state.mode];
    return state.mode === 'path'
        ? {mode: 'path', nodes: value === null ? null : cloneNodes(value as PathNode[])}
        : {mode: 'draw', path: value === null ? null : cloneEditorPath(value as EditorPath)};
}

export function currentEditorPath(
    state: StudioState,
    color: StudioColor = state.activeColor,
    mode: StudioMode = state.mode,
): EditorPath {
    const value = state.paths[color][mode];
    if (color === 'blue' && value === null) {
        return reflectPathAcrossBaseline(currentEditorPath(state, 'red', mode), POINT_A, POINT_B);
    }
    if (mode === 'path') {
        return nodesToPath(value as PathNode[]);
    }
    return cloneEditorPath(value as EditorPath);
}

export function normalizedStudioPaths(state: StudioState): TessellationsStudioPaths {
    const red = serializePath(normalizeEditorPath(currentEditorPath(state, 'red')));
    const blueValue = state.paths.blue[state.mode];
    if (blueValue === null) {
        return {red};
    }
    return {
        red,
        blue: serializePath(normalizeEditorPath(currentEditorPath(state, 'blue'))),
    };
}

export function studioPathsEqual(left: TessellationsStudioPaths, right: TessellationsStudioPaths): boolean {
    return left.red === right.red && left.blue === right.blue;
}

function snapshotsEqual(left: EditableSnapshot, right: EditableSnapshot): boolean {
    return JSON.stringify(left) === JSON.stringify(right);
}

function replaceActive(state: StudioState, snapshot: EditableSnapshot): StudioState {
    if (snapshot.mode !== state.mode) {
        return state;
    }
    const colorPaths = state.paths[state.activeColor];
    const nextColorPaths: ColorPaths = snapshot.mode === 'path'
        ? {...colorPaths, path: snapshot.nodes === null ? null : cloneNodes(snapshot.nodes)}
        : {...colorPaths, draw: snapshot.path === null ? null : cloneEditorPath(snapshot.path)};
    return {
        ...state,
        paths: {...state.paths, [state.activeColor]: nextColorPaths},
    };
}

function withHistory(
    state: StudioState,
    color: StudioColor,
    mode: StudioMode,
    history: History,
): StudioState {
    return {
        ...state,
        histories: {
            ...state.histories,
            [color]: {...state.histories[color], [mode]: history},
        },
    };
}

function commit(state: StudioState, before: EditableSnapshot): StudioState {
    const after = activeSnapshot(state);
    if (before.mode !== state.mode || snapshotsEqual(before, after)) {
        return state;
    }
    const history = state.histories[state.activeColor][state.mode];
    return withHistory(state, state.activeColor, state.mode, {
        past: [...history.past, cloneSnapshot(before)],
        future: [],
    });
}

function restoreHistory(state: StudioState, direction: 'undo' | 'redo'): StudioState {
    const history = state.histories[state.activeColor][state.mode];
    const source = direction === 'undo' ? history.past : history.future;
    const target = direction === 'undo' ? history.future : history.past;
    const restored = source.at(-1);
    if (restored === undefined) {
        return state;
    }
    const current = activeSnapshot(state);
    const next = replaceActive(state, restored);
    const nextHistory = direction === 'undo'
        ? {past: source.slice(0, -1), future: [...target, current]}
        : {past: [...target, current], future: source.slice(0, -1)};
    return {
        ...withHistory(next, state.activeColor, state.mode, nextHistory),
        status: direction === 'undo' ? 'Undone' : 'Redone',
    };
}

function clearActive(state: StudioState): StudioState {
    const before = activeSnapshot(state);
    const cleared: EditableSnapshot = state.mode === 'path'
        ? {
            mode: 'path',
            nodes: state.activeColor === 'blue' ? null : createBaselineNodes(),
        }
        : {
            mode: 'draw',
            path: state.activeColor === 'blue' ? null : nodesToPath(createBaselineNodes()),
        };
    const replaced = replaceActive(state, cleared);
    return {
        ...commit(replaced, before),
        deleteMode: false,
        status: state.activeColor === 'blue' ? 'Using red mirror' : 'Cleared',
    };
}

export function studioReducer(state: StudioState, action: StudioAction): StudioState {
    switch (action.type) {
        case 'switch-mode':
            if (action.mode === state.mode) return state;
            return {
                ...state,
                mode: action.mode,
                deleteMode: false,
                status: action.mode === 'path' ? 'Path mode' : 'Draw mode',
            };
        case 'switch-color':
            if (action.color === state.activeColor) return state;
            return {
                ...state,
                activeColor: action.color,
                deleteMode: false,
                status: action.color === 'red' ? 'Editing red' : 'Editing blue',
            };
        case 'switch-shape':
            if (action.shape === state.shape) return state;
            return {
                ...state,
                shape: action.shape,
                status: action.shape === 'rhombus'
                    ? 'Rhombus tiles'
                    : action.shape === 'square' ? 'Square tiles' : 'Hex tiles',
            };
        case 'set-rhombus-angle':
            return {
                ...state,
                rhombusAngleDegrees: action.angle,
                status: `${action.angle} degree rhombus`,
            };
        case 'set-status':
            return {...state, status: action.status};
        case 'set-touch-controls':
            return {...state, touchControlsAvailable: action.available};
        case 'toggle-delete-mode':
            return {
                ...state,
                deleteMode: !state.deleteMode,
                status: state.deleteMode ? 'Delete off' : 'Delete on',
            };
        case 'replace-active':
            return replaceActive(state, action.value);
        case 'commit':
            return commit(state, action.before);
        case 'clear':
            return clearActive(state);
        case 'undo':
        case 'redo':
            return restoreHistory(state, action.type);
        case 'load-preset': {
            const parsed = pathsFromValue(action.value);
            return {
                ...state,
                mode: 'path',
                paths: parsed.paths,
                histories: emptyHistories(),
                deleteMode: false,
                status: parsed.externalError ?? `Loaded ${action.label}`,
                externalError: parsed.externalError,
            };
        }
        case 'external-value': {
            const parsed = pathsFromValue(action.value);
            return {
                ...state,
                paths: parsed.paths,
                histories: emptyHistories(),
                deleteMode: false,
                status: parsed.externalError ?? 'Paths updated',
                externalError: parsed.externalError,
            };
        }
    }
}
