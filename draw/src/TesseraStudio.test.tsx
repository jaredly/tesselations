// @vitest-environment jsdom

import {cleanup, fireEvent, render, waitFor, within} from '@testing-library/react';
import {afterEach, beforeAll, beforeEach, describe, expect, test, vi} from 'vitest';
import {useState} from 'react';
import {TessellationsStudio} from './TessellationsStudio.js';
import {jigsawTessellationPresets} from './presets.js';
import type {TessellationsStudioPaths} from './studio-state.js';

const {renderBoardPreviewMock} = vi.hoisted(() => ({
    renderBoardPreviewMock: vi.fn(),
}));

vi.mock('./board-preview.js', () => ({
    renderBoardPreview: renderBoardPreviewMock,
}));

const RED = 'M 0 0 C .2 -.3 .8 -.3 1 0';
const BLUE = 'M 0 0 C .2 .4 .8 .4 1 0';

beforeAll(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
        configurable: true,
        value() {
            this.setAttribute('open', '');
        },
    });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
        configurable: true,
        value() {
            this.removeAttribute('open');
            this.dispatchEvent(new Event('close'));
        },
    });
});

beforeEach(() => {
    renderBoardPreviewMock.mockReset();
    renderBoardPreviewMock.mockImplementation((options: {seed?: string}) => ({
        status: 'solved',
        seed: options.seed ?? `preview-seed-${renderBoardPreviewMock.mock.calls.length}`,
        svg: '<svg viewBox="0 0 1 1"></svg>',
    }));
});

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

function Harness({initial = {red: RED}}: {readonly initial?: TessellationsStudioPaths}) {
    const [value, setValue] = useState(initial);
    return <TessellationsStudio value={value} onChange={setValue} />;
}

describe('TessellationsStudio', () => {
    test('renders controlled paths and the hex tile catalog', () => {
        const view = render(<Harness initial={{red: RED, blue: BLUE}} />);
        expect(view.getByRole('heading', {name: 'Tessellations Path Studio'})).toBeTruthy();
        expect(view.getByRole('img', {name: 'Edit red fundamental path'}).querySelector('.editor-path')
            ?.getAttribute('d')).toBe('M 40 210 C 88 138 232 138 280 210');
        expect(view.getAllByRole('img', {name: /Tile type .* preview/})).toHaveLength(8);
    });

    test('switches shape, mode, and active side declaratively', () => {
        const view = render(<Harness />);
        fireEvent.click(within(view.getByRole('group', {name: 'Tile shape'})).getByRole('button', {name: 'Square'}));
        expect(view.getAllByRole('img', {name: /Tile type .* preview/})).toHaveLength(4);

        fireEvent.click(within(view.getByRole('group', {name: 'Editing mode'})).getByRole('button', {name: 'Draw'}));
        fireEvent.click(within(view.getByRole('group', {name: 'Edge side'})).getByRole('button', {name: 'Blue'}));
        expect(view.getByRole('heading', {name: 'Draw blue path'})).toBeTruthy();
    });

    test('shows shape-specific preset thumbnails and omits them for rhombus', () => {
        const view = render(<Harness />);
        const examples = within(view.getByRole('region', {name: 'Examples'}));
        expect(examples.getAllByRole('button', {name: /Load .* preset/})).toHaveLength(5);
        expect(examples.getByRole('button', {name: 'Load Sea Creatures preset'})).toBeTruthy();
        for (const button of examples.getAllByRole('button', {name: /Load .* preset/})) {
            expect(button.querySelectorAll('[data-tile-type="0"]').length).toBeGreaterThan(0);
            expect(button.querySelector('[data-tile-type]:not([data-tile-type="0"])')).toBeNull();
        }

        const shapeControl = within(view.getByRole('group', {name: 'Tile shape'}));
        fireEvent.click(shapeControl.getByRole('button', {name: 'Square'}));
        expect(within(view.getByRole('region', {name: 'Examples'}))
            .getAllByRole('button', {name: /Load .* preset/})).toHaveLength(1);
        fireEvent.click(shapeControl.getByRole('button', {name: 'Rhombus'}));
        expect(view.queryByRole('region', {name: 'Examples'})).toBeNull();
    });

    test('loads complete presets once, removes omitted blue, and returns to Path mode', () => {
        const onChange = vi.fn();
        const view = render(
            <TessellationsStudio value={{red: RED, blue: BLUE}} onChange={onChange} />,
        );
        const modeControl = within(view.getByRole('group', {name: 'Editing mode'}));
        const sideControl = within(view.getByRole('group', {name: 'Edge side'}));
        fireEvent.click(modeControl.getByRole('button', {name: 'Draw'}));
        fireEvent.click(sideControl.getByRole('button', {name: 'Blue'}));
        fireEvent.click(view.getByRole('button', {name: 'Clear'}));
        expect((view.getByRole('button', {name: 'Undo'}) as HTMLButtonElement).disabled).toBe(false);
        onChange.mockClear();

        fireEvent.click(view.getByRole('button', {name: 'Load Rags preset'}));
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange).toHaveBeenLastCalledWith(jigsawTessellationPresets.hex[3]!.paths);
        expect(modeControl.getByRole('button', {name: 'Path'}).getAttribute('aria-pressed')).toBe('true');
        expect(sideControl.getByRole('button', {name: 'Blue'}).getAttribute('aria-pressed')).toBe('true');
        expect(view.getByRole('heading', {name: 'Edit blue path'})).toBeTruthy();
        expect((view.getByRole('button', {name: 'Undo'}) as HTMLButtonElement).disabled).toBe(true);

        fireEvent.click(view.getByRole('button', {name: 'Load Beetles preset'}));
        expect(onChange).toHaveBeenCalledTimes(2);
        expect(onChange).toHaveBeenLastCalledWith(jigsawTessellationPresets.hex[0]!.paths);
        expect(onChange.mock.calls[1]?.[0].blue).toBeUndefined();
    });

    test('updates preset examples with a controlled shape prop', () => {
        const props = {value: {red: RED}, onChange: () => {}};
        const view = render(<TessellationsStudio {...props} shape="square" />);
        expect(view.getByRole('button', {name: 'Load Rags preset'})).toBeTruthy();
        expect(view.queryByRole('button', {name: 'Load Beetles preset'})).toBeNull();

        view.rerender(<TessellationsStudio {...props} shape="hex" />);
        expect(view.getByRole('button', {name: 'Load Beetles preset'})).toBeTruthy();
    });

    test('keeps omitted shape and angle uncontrolled while notifying callbacks', () => {
        const onShapeChange = vi.fn();
        const onAngleChange = vi.fn();
        const view = render(
            <TessellationsStudio
                value={{red: RED}}
                onChange={() => {}}
                onShapeChange={onShapeChange}
                onRhombusAngleDegreesChange={onAngleChange}
            />,
        );

        const shapeControl = within(view.getByRole('group', {name: 'Tile shape'}));
        fireEvent.click(shapeControl.getByRole('button', {name: 'Rhombus'}));
        expect(onShapeChange).toHaveBeenLastCalledWith('rhombus');
        expect(view.getAllByRole('img', {name: /Tile type .* preview/})).toHaveLength(2);

        const angle = view.getByRole('spinbutton', {name: 'Rhombus angle in degrees'}) as HTMLInputElement;
        expect(angle.value).toBe('60');
        fireEvent.change(angle, {target: {value: '72.5'}});
        expect(onAngleChange).toHaveBeenLastCalledWith(72.5);
        expect(angle.value).toBe('72.5');

        fireEvent.click(shapeControl.getByRole('button', {name: 'Square'}));
        fireEvent.click(shapeControl.getByRole('button', {name: 'Rhombus'}));
        expect((view.getByRole('spinbutton', {name: 'Rhombus angle in degrees'}) as HTMLInputElement).value)
            .toBe('72.5');
    });

    test('treats controlled values without callbacks as read-only', () => {
        const view = render(
            <TessellationsStudio
                value={{red: RED}}
                onChange={() => {}}
                shape="rhombus"
                rhombusAngleDegrees={60}
            />,
        );
        const shapeControl = within(view.getByRole('group', {name: 'Tile shape'}));
        fireEvent.click(shapeControl.getByRole('button', {name: 'Square'}));
        expect(shapeControl.getByRole('button', {name: 'Rhombus'}).getAttribute('aria-pressed')).toBe('true');
        expect(view.getAllByRole('img', {name: /Tile type .* preview/})).toHaveLength(2);

        const angle = view.getByRole('spinbutton', {name: 'Rhombus angle in degrees'}) as HTMLInputElement;
        fireEvent.change(angle, {target: {value: '80'}});
        expect(angle.value).toBe('60');
    });

    test('controlled callbacks request normalized values without local drift', () => {
        const onShapeChange = vi.fn();
        const onAngleChange = vi.fn();
        const view = render(
            <TessellationsStudio
                value={{red: RED}}
                onChange={() => {}}
                shape="rhombus"
                onShapeChange={onShapeChange}
                rhombusAngleDegrees={200}
                onRhombusAngleDegreesChange={onAngleChange}
            />,
        );

        const shapeControl = within(view.getByRole('group', {name: 'Tile shape'}));
        fireEvent.click(shapeControl.getByRole('button', {name: 'Hex'}));
        expect(onShapeChange).toHaveBeenLastCalledWith('hex');
        expect(shapeControl.getByRole('button', {name: 'Rhombus'}).getAttribute('aria-pressed')).toBe('true');

        const angle = view.getByRole('spinbutton', {name: 'Rhombus angle in degrees'}) as HTMLInputElement;
        expect(angle.value).toBe('179');
        fireEvent.change(angle, {target: {value: '0'}});
        expect(onAngleChange).toHaveBeenLastCalledWith(1);
        expect(angle.value).toBe('179');
    });

    test('controlled prop changes update geometry without resetting path history', () => {
        const onChange = vi.fn();
        const props = {value: {red: RED}, onChange};
        const view = render(<TessellationsStudio {...props} shape="hex" />);
        const hexGuide = view.container.querySelector('.editor-bounds')?.getAttribute('d');

        fireEvent.click(view.getByRole('button', {name: 'Clear'}));
        expect((view.getByRole('button', {name: 'Undo'}) as HTMLButtonElement).disabled).toBe(false);

        view.rerender(
            <TessellationsStudio
                {...props}
                shape="rhombus"
                rhombusAngleDegrees={60}
            />,
        );
        expect(view.getAllByRole('img', {name: /Tile type .* preview/})).toHaveLength(2);
        expect(view.container.querySelector('.editor-bounds')?.getAttribute('d')).not.toBe(hexGuide);
        expect((view.getByRole('spinbutton', {name: 'Rhombus angle in degrees'}) as HTMLInputElement).value)
            .toBe('60');
        expect((view.getByRole('button', {name: 'Undo'}) as HTMLButtonElement).disabled).toBe(false);

        view.rerender(
            <TessellationsStudio
                {...props}
                shape="rhombus"
                rhombusAngleDegrees={-10}
            />,
        );
        expect((view.getByRole('spinbutton', {name: 'Rhombus angle in degrees'}) as HTMLInputElement).value)
            .toBe('1');
        expect((view.getByRole('button', {name: 'Undo'}) as HTMLButtonElement).disabled).toBe(false);
    });

    test('clears authored blue through the controlled callback and supports undo', () => {
        const onChange = vi.fn();
        const view = render(<TessellationsStudio value={{red: RED, blue: BLUE}} onChange={onChange} />);
        fireEvent.click(within(view.getByRole('group', {name: 'Edge side'})).getByRole('button', {name: 'Blue'}));
        fireEvent.click(view.getByRole('button', {name: 'Clear'}));
        expect(onChange).toHaveBeenLastCalledWith({red: 'M 0 0 C 0.2 -0.3 0.8 -0.3 1 0'});
        expect((view.getByRole('button', {name: 'Undo'}) as HTMLButtonElement).disabled).toBe(false);
    });

    test('imports path data and emits the normalized controlled value', () => {
        const onChange = vi.fn();
        const view = render(<TessellationsStudio value={{red: RED}} onChange={onChange} />);
        fireEvent.click(view.getByRole('button', {name: 'Path data'}));
        const textarea = view.getByRole('textbox', {name: 'Normalized red SVG path'});
        fireEvent.change(textarea, {target: {value: 'M 0 0 Q .5 .5 1 0'}});
        fireEvent.click(view.getByRole('button', {name: 'Import'}));
        expect(onChange).toHaveBeenLastCalledWith({
            red: 'M 0 0 C 0.333333 0.333333 0.666667 0.333333 1 0',
        });
    });

    test('shows a nonfatal status for invalid external data', () => {
        const view = render(<TessellationsStudio value={{red: 'invalid'}} onChange={() => {}} />);
        expect(view.getByText(/supplied red path is invalid/)).toBeTruthy();
        expect(view.getByRole('img', {name: 'Edit red fundamental path'}).querySelector('.editor-path')
            ?.getAttribute('d')).toBe('M 40 210 C 40 210 280 210 280 210');
    });

    test('mounts multiple instances without duplicate IDs', () => {
        const view = render(
            <>
                <TessellationsStudio value={{red: RED}} onChange={() => {}} />
                <TessellationsStudio value={{red: BLUE}} onChange={() => {}} />
            </>,
        );
        const ids = [...view.container.querySelectorAll('[id]')].map((element) => element.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(view.getAllByRole('group', {name: 'Tile shape'})).toHaveLength(2);
    });

    test('refreshes an open board preview for controlled geometry and external paths', async () => {
        const view = render(
            <TessellationsStudio
                value={{red: RED}}
                onChange={() => {}}
                shape="rhombus"
                rhombusAngleDegrees={60}
            />,
        );
        fireEvent.click(view.getByRole('button', {name: 'Preview'}));
        expect(renderBoardPreviewMock).toHaveBeenLastCalledWith(expect.objectContaining({
            shape: 'rhombus',
            rhombusAngleDegrees: 60,
            redPathData: 'M 0 0 C 0.2 -0.3 0.8 -0.3 1 0',
        }));
        const initialSeed = renderBoardPreviewMock.mock.results[0]?.value.seed as string;

        view.rerender(
            <TessellationsStudio
                value={{red: BLUE}}
                onChange={() => {}}
                shape="rhombus"
                rhombusAngleDegrees={72.5}
            />,
        );
        await waitFor(() => expect(renderBoardPreviewMock).toHaveBeenLastCalledWith(expect.objectContaining({
            shape: 'rhombus',
            rhombusAngleDegrees: 72.5,
            redPathData: 'M 0 0 C 0.2 0.4 0.8 0.4 1 0',
            seed: initialSeed,
        })));

        fireEvent.click(view.getByRole('button', {name: 'Regenerate'}));
        expect(renderBoardPreviewMock).toHaveBeenLastCalledWith(expect.not.objectContaining({seed: expect.anything()}));
    });

    test('refreshes an open preview after an emitted path edit but not while closed', async () => {
        const view = render(<Harness />);
        fireEvent.click(view.getByRole('button', {name: 'Preview'}));
        const initialCalls = renderBoardPreviewMock.mock.calls.length;
        fireEvent.click(view.getByRole('button', {name: 'Clear'}));
        await waitFor(() => expect(renderBoardPreviewMock.mock.calls.length).toBeGreaterThan(initialCalls));
        const refreshedCalls = renderBoardPreviewMock.mock.calls.length;

        fireEvent.click(view.getByRole('button', {name: 'Close board preview'}));
        fireEvent.click(within(view.getByRole('group', {name: 'Tile shape'})).getByRole('button', {name: 'Square'}));
        await Promise.resolve();
        expect(renderBoardPreviewMock).toHaveBeenCalledTimes(refreshedCalls);
    });
});
