import {useId} from 'react';
import {
    normalizeEditorPath,
    nodesToPath,
    previewSystem,
    previewViewBox,
    reflectPathAcrossBaseline,
    serializePath,
    type EditorPath,
    type TileShape,
} from '../geometry.js';
import {parsePathDataToNodes} from '../path-data.js';
import type {JigsawTessellationPreset} from '../presets.js';
import {TilePreviewSvg} from './TilePreviews.js';

const UNIT_START = {x: 0, y: 0};
const UNIT_END = {x: 1, y: 0};

interface PresetPreview {
    readonly redPathData: string;
    readonly bluePathData: string;
    readonly viewBox: string;
}

function normalizedPath(pathData: string): EditorPath {
    return normalizeEditorPath(nodesToPath(parsePathDataToNodes(pathData)));
}

function presetPreview(
    preset: JigsawTessellationPreset,
    shape: TileShape,
    rhombusAngleDegrees: number,
): PresetPreview {
    const redPath = normalizedPath(preset.paths.red);
    const bluePath = preset.paths.blue === undefined
        ? reflectPathAcrossBaseline(redPath, UNIT_START, UNIT_END)
        : normalizedPath(preset.paths.blue);
    return {
        redPathData: serializePath(redPath),
        bluePathData: serializePath(bluePath),
        viewBox: previewViewBox(redPath, {
            bluePath,
            strokeWidth: 0.02,
            system: previewSystem(shape, rhombusAngleDegrees),
        }),
    };
}

export function PresetStrip({
    presets,
    shape,
    rhombusAngleDegrees,
    onLoad,
}: {
    readonly presets: readonly JigsawTessellationPreset[];
    readonly shape: TileShape;
    readonly rhombusAngleDegrees: number;
    readonly onLoad: (preset: JigsawTessellationPreset) => void;
}) {
    const headingId = useId();
    return (
        <section className="preset-region" aria-labelledby={headingId}>
            <h3 className="preset-heading" id={headingId}>Examples</h3>
            <div className="preset-strip">
                {presets.map((preset) => {
                    const preview = presetPreview(preset, shape, rhombusAngleDegrees);
                    return (
                        <button
                            className="preset-button"
                            type="button"
                            key={`${shape}:${preset.id}`}
                            aria-label={`Load ${preset.label} preset`}
                            onClick={() => onLoad(preset)}
                        >
                            <TilePreviewSvg
                                className="preset-thumbnail"
                                shape={shape}
                                rhombusAngleDegrees={rhombusAngleDegrees}
                                redPathData={preview.redPathData}
                                bluePathData={preview.bluePathData}
                                viewBox={preview.viewBox}
                                tileType={0}
                                decorative
                            />
                            <span>{preset.label}</span>
                        </button>
                    );
                })}
            </div>
        </section>
    );
}
