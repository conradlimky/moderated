import React from 'react';
import ReactDOM from 'react-dom/client';
// stylesheets first, so the tabs' own styles (imported with their components) come after them
import './styles/tokens.css';
import './styles/controls.css';
import './index.css';
import './styles/common.css';
import { Shell } from './shell/Shell';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <Shell />
  </React.StrictMode>,
);
