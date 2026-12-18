import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ScopeShell } from './shell/ScopeShell';
import { ShellProvider } from './shell/ShellContext';
import './theme/disco.css';
import './theme/civic-blue.css';
import './theme/base.css';
import './theme/shell.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <ShellProvider>
        <ScopeShell />
      </ShellProvider>
    </BrowserRouter>
  </StrictMode>,
);
