import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { registerSW } from './pwa.js';
import { initTheme } from './theme.js';
import './styles.css';

initTheme();
registerSW();
createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
