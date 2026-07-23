import {describe, expect, test} from 'vitest';
import {normalizeEditorPath, nodesToPath} from './geometry.js';
import {parsePathDataToNodes} from './path-data.js';
import {jigsawTessellationPresets} from './presets.js';

describe('jigsawTessellationPresets', () => {
    test('contains the expected shape-specific catalog', () => {
        expect(jigsawTessellationPresets.hex.map(({id, label}) => ({id, label}))).toEqual([
            {id: 'beetles', label: 'Beetles'},
            {id: 'sea-creatures', label: 'Sea Creatures'},
            {id: 'sheep', label: 'Sheep'},
            {id: 'rags', label: 'Rags'},
            {id: 'leaves', label: 'Leaves'},
        ]);
        expect(jigsawTessellationPresets.square.map(({id, label}) => ({id, label}))).toEqual([
            {id: 'rags', label: 'Rags'},
        ]);
        expect('rhombus' in jigsawTessellationPresets).toBe(false);
    });

    test('uses unique IDs within each shape', () => {
        for (const presets of Object.values(jigsawTessellationPresets)) {
            const ids = presets.map(({id}) => id);
            expect(new Set(ids).size).toBe(ids.length);
        }
    });

    test('contains supported paths normalized between the required endpoints', () => {
        for (const presets of Object.values(jigsawTessellationPresets)) {
            for (const preset of presets) {
                for (const pathData of Object.values(preset.paths)) {
                    const path = normalizeEditorPath(nodesToPath(parsePathDataToNodes(pathData)));
                    expect(path.start).toEqual({x: 0, y: 0});
                    expect(path.commands.at(-1)?.end).toEqual({x: 1, y: 0});
                }
            }
        }
    });
});
