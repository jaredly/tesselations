import {useState} from 'react';
import {TesselationsStudio, type TesselationsStudioPaths} from './TesselationsStudio.js';

const BASELINE_PATH = 'M 0 0 C 0 0 1 0 1 0';

export function App() {
    const [paths, setPaths] = useState<TesselationsStudioPaths>({red: BASELINE_PATH});
    return <TesselationsStudio value={paths} onChange={setPaths} />;
}
