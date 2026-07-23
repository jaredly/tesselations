import {useId} from 'react';
import {
    edgePlacementMatrix,
    matrixAttribute,
    previewSystem,
    tileEdges,
    type TileShape,
} from '../geometry.js';

const STROKE_COLORS = {red: '#d32f2f', blue: '#1976d2'} as const;

export interface TilePreviewsProps {
    readonly shape: TileShape;
    readonly rhombusAngleDegrees: number;
    readonly redPathData: string;
    readonly bluePathData: string;
    readonly viewBox: string;
}

interface TilePreviewSvgProps extends TilePreviewsProps {
    readonly tileType: number;
    readonly className?: string;
    readonly decorative?: boolean;
}

export function TilePreviewSvg({
    shape,
    rhombusAngleDegrees,
    redPathData,
    bluePathData,
    viewBox,
    tileType,
    className,
    decorative = false,
}: TilePreviewSvgProps) {
    const idPrefix = useId().replaceAll(':', '');
    const system = previewSystem(shape, rhombusAngleDegrees);
    const polygonPoints = system.vertices.map((point) => `${point.x},${point.y}`).join(' ');
    const redId = `${idPrefix}-${shape}-red-${tileType}`;
    const blueId = `${idPrefix}-${shape}-blue-${tileType}`;
    const edges = tileEdges(tileType, system);

    return (
        <svg
            className={className}
            viewBox={viewBox}
            role={decorative ? undefined : 'img'}
            aria-label={decorative ? undefined : `Tile type ${tileType} preview`}
            aria-hidden={decorative ? true : undefined}
            preserveAspectRatio="xMidYMid meet"
        >
            <defs>
                <path id={redId} d={redPathData} />
                <path id={blueId} d={bluePathData} />
            </defs>
            <polygon className="preview-guide" points={polygonPoints} />
            {edges.map((label, direction) => {
                const start = system.vertices[direction]!;
                const end = system.vertices[(direction + 1) % system.vertices.length]!;
                return (
                    <use
                        key={direction}
                        href={`#${label.color === 'blue' ? blueId : redId}`}
                        className="preview-edge"
                        stroke={STROKE_COLORS[label.color]}
                        transform={matrixAttribute(edgePlacementMatrix(start, end, label.sign))}
                        data-tile-type={tileType}
                        data-edge={direction}
                        data-color={label.color}
                        data-sign={label.sign}
                    />
                );
            })}
        </svg>
    );
}

export function TilePreviews({
    shape,
    rhombusAngleDegrees,
    redPathData,
    bluePathData,
    viewBox,
}: TilePreviewsProps) {
    const system = previewSystem(shape, rhombusAngleDegrees);

    return (
        <div className="tile-grid" data-testid="tile-grid">
            {Array.from({length: system.typeCount}, (_, tileType) => (
                <figure className="tile-preview" key={tileType}>
                    <TilePreviewSvg
                        shape={shape}
                        rhombusAngleDegrees={rhombusAngleDegrees}
                        redPathData={redPathData}
                        bluePathData={bluePathData}
                        viewBox={viewBox}
                        tileType={tileType}
                    />
                    <figcaption>Type {tileType}</figcaption>
                </figure>
            ))}
        </div>
    );
}
