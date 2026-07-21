import {useState} from 'react';
import {TesseraStudio, type TesseraStudioPaths} from './TesseraStudio.js';

const BASELINE_PATH = 'M 0 0 C 0 0 1 0 1 0';

export function App() {
    const [paths, setPaths] = useState<TesseraStudioPaths>({red: BASELINE_PATH});
    return <TesseraStudio value={paths} onChange={setPaths} />;
}
