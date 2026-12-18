import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { CompareProvider } from '../features/catalog/compare';
import { installDemo, isDemo } from '../demo';
import { ToastProvider } from '../ui';
import { App } from './App';
import { startLiquid } from './liquid';
import './theme.css';

document.addEventListener('pointerdown', (event) => {
  const button = (event.target as Element).closest<HTMLElement>('.btn');
  if (!button) return;
  const box = button.getBoundingClientRect();
  button.style.setProperty('--px', `${event.clientX - box.left}px`);
  button.style.setProperty('--py', `${event.clientY - box.top}px`);
  button.classList.remove('pressed');
  void button.offsetWidth;
  button.classList.add('pressed');
});

if (isDemo) installDemo();
startLiquid();

const client = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <ToastProvider>
          <CompareProvider>
            <App />
          </CompareProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
