import {createRoot} from 'react-dom/client';
import {App} from './App.js';
import './styles.css';
import './standalone.css';

const root = document.getElementById('root');
if (root === null) {
    throw new Error('Tessellations Studio root element is unavailable.');
}

createRoot(root).render(<App />);
