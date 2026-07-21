// @vitest-environment jsdom

import {cleanup, fireEvent, render, within} from '@testing-library/react';
import {afterEach, beforeAll, describe, expect, test, vi} from 'vitest';
import {useState} from 'react';
import {TessellationsStudio} from './TessellationsStudio.js';
import type {TessellationsStudioPaths} from './studio-state.js';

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
});
