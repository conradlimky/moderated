import React from 'react';
import ReactDOM from 'react-dom/client';
import { Shell } from './shell/Shell';
import './index.css';
import './styles/common.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <Shell />
  </React.StrictMode>,
);
