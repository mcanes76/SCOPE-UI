import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ScopeShell } from './shell/ScopeShell';
import { ShellProvider } from './shell/ShellContext';
import './theme/disco.css';
import './theme/base.css';
import './theme/shell.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ShellProvider>
          <ScopeShell />
        </ShellProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
