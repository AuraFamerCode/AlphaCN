import React from 'react';
import { createRoot } from 'react-dom/client';
import '../local-skill.js';
import './styles.css';
import '../professional.css';
import App from './App.jsx';

try {
  if (window.localStorage.getItem('marketTheme') === 'dark') {
    document.documentElement.classList.add('dark-mode');
  }
} catch {
  // The app remains usable if browser storage is unavailable.
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
