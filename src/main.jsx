import { createRoot } from 'react-dom/client';
import Shell from './shell';
import './styles.css';
import './dots/dots.css';
import './metaballs/metaballs.css';

createRoot(document.getElementById('root')).render(<Shell />);
