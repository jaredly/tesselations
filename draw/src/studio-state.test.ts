import {describe, expect, test} from 'vitest';
import {moveAnchor, nodesToPath, normalizeEditorPath, serializePath} from './geometry.js';
import {
    BASELINE_PATH_DATA,
    activeSnapshot,
    createStudioState,
    normalizedStudioPaths,
    studioPathsEqual,
    studioReducer,
} from './studio-state.js';

const RED = 'M 0 0 C .2 -.3 .8 -.3 1 0';
const BLUE = 'M 0 0 C .2 .4 .8 .4 1 0';

describe('Studio state', () => {
    test('initializes controlled red and optional blue paths', () => {
        const mirrored = createStudioState({red: RED});
        expect(normalizedStudioPaths(mirrored).red).toBe('M 0 0 C 0.2 -0.3 0.8 -0.3 1 0');
        expect(normalizedStudioPaths(mirrored).blue).toBeUndefined();

        const authored = createStudioState({red: RED, blue: BLUE});
        expect(normalizedStudioPaths(authored).blue).toBe('M 0 0 C 0.2 0.4 0.8 0.4 1 0');
    });

    test('uses a safe visible fallback for malformed external paths', () => {
        const state = createStudioState({red: 'not a path', blue: BLUE});
        expect(normalizedStudioPaths(state)).toEqual({
            red: BASELINE_PATH_DATA,
            blue: 'M 0 0 C 0.2 0.4 0.8 0.4 1 0',
        });
        expect(state.externalError).toMatch(/red path is invalid/);
    });

    test('commits one edit and restores it with undo and redo', () => {
        const initial = createStudioState({red: RED});
        const before = activeSnapshot(initial);
        if (before.mode !== 'path' || before.nodes === null) throw new Error('Expected path nodes');
        const withInterior = studioReducer(initial, {
            type: 'replace-active',
            value: {
                mode: 'path',
                nodes: [
                    before.nodes[0]!,
                    {
                        anchor: {x: 160, y: 180},
                        incoming: {x: 120, y: 160},
                        outgoing: {x: 200, y: 160},
                    },
                    before.nodes[1]!,
                ],
            },
        });
        const committed = studioReducer(withInterior, {type: 'commit', before});
        expect(committed.histories.red.path.past).toHaveLength(1);

        const undone = studioReducer(committed, {type: 'undo'});
        expect(normalizedStudioPaths(undone).red).toBe(normalizedStudioPaths(initial).red);
        const redone = studioReducer(undone, {type: 'redo'});
        expect(normalizedStudioPaths(redone).red).toBe(normalizedStudioPaths(committed).red);
    });

    test('keeps histories isolated by color and mode', () => {
        const initial = createStudioState({red: RED, blue: BLUE});
        const before = activeSnapshot(initial);
        if (before.mode !== 'path' || before.nodes === null) throw new Error('Expected path nodes');
        const changed = moveAnchor([
            before.nodes[0]!,
            {anchor: {x: 160, y: 180}, incoming: {x: 150, y: 180}, outgoing: {x: 170, y: 180}},
            before.nodes[1]!,
        ], 1, {x: 0, y: 10});
        const committed = studioReducer(
            studioReducer(initial, {type: 'replace-active', value: {mode: 'path', nodes: changed}}),
            {type: 'commit', before},
        );
        const blue = studioReducer(committed, {type: 'switch-color', color: 'blue'});
        expect(blue.histories.blue.path.past).toHaveLength(0);
        const draw = studioReducer(blue, {type: 'switch-mode', mode: 'draw'});
        expect(draw.histories.blue.draw.past).toHaveLength(0);
        expect(committed.histories.red.path.past).toHaveLength(1);
    });

    test('clearing authored blue returns to the reflected red contract', () => {
        const state = studioReducer(createStudioState({red: RED, blue: BLUE}), {
            type: 'switch-color',
            color: 'blue',
        });
        const cleared = studioReducer(state, {type: 'clear'});
        expect(normalizedStudioPaths(cleared)).toEqual({
            red: 'M 0 0 C 0.2 -0.3 0.8 -0.3 1 0',
        });
        expect(cleared.histories.blue.path.past).toHaveLength(1);
    });

    test('external replacement resets histories but equality accepts a parent echo', () => {
        const initial = createStudioState({red: RED});
        const canonical = normalizedStudioPaths(initial);
        expect(studioPathsEqual(canonical, {...canonical})).toBe(true);
        expect(studioPathsEqual(canonical, {red: BLUE})).toBe(false);

        const before = activeSnapshot(initial);
        if (before.mode !== 'path' || before.nodes === null) throw new Error('Expected path nodes');
        const path = nodesToPath(before.nodes);
        const normalized = serializePath(normalizeEditorPath(path));
        const committed = studioReducer(initial, {type: 'commit', before});
        expect(normalized).toBe(canonical.red);
        const replaced = studioReducer(committed, {
            type: 'external-value',
            value: {red: BLUE},
        });
        expect(replaced.histories.red.path.past).toHaveLength(0);
        expect(normalizedStudioPaths(replaced).red).toContain('0.4');
    });
});
