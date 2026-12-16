// Ponto de partida do app: liga o React à página.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import './styles/global.css';
import { installTestHooks } from './app/testHooks.ts';
import { applyTheme, quickTheme } from './app/theme.ts';

installTestHooks();
applyTheme(quickTheme());          // etapa 4F: o tema escolhido já na primeira pintura da tela

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
