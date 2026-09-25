import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '@/App';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { bootstrap } from '@/state/app';
import './index.css';

if (import.meta.env.DEV) {
  // Handy for debugging in the console: __gfo.layouts.getState()
  void import('@/state/layoutStore').then(({ useLayoutStore }) => {
    (window as unknown as { __gfo: unknown }).__gfo = { layouts: useLayoutStore };
  });
}

const root = createRoot(document.getElementById('root')!);

void bootstrap().finally(() => {
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
});
