import {useState} from 'react';
import {TessellationsStudio, type TessellationsStudioPaths} from './TessellationsStudio.js';

const BASELINE_PATH = 'M 0 0 C 0 0 1 0 1 0';

export function App() {
    const [paths, setPaths] = useState<TessellationsStudioPaths>({red: BASELINE_PATH});
    return <TessellationsStudio value={paths} onChange={setPaths} />;
}
