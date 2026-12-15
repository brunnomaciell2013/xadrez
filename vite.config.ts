// Configuração do Vite: monta o app para o GitHub Pages e gera o Service Worker (modo offline) sozinho.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Lista de permissões (CSP): o app só pode carregar código dele mesmo. Só na versão montada,
// porque o modo de desenvolvimento do Vite precisa de scripts embutidos.
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'";
const cspPlugin = {
  name: 'xadrez-csp',
  apply: 'build' as const,
  transformIndexHtml: (html: string) => html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`)
};

export default defineConfig({
  // O site fica em https://brunnomaciell2013.github.io/xadrez/ — por isso o caminho base é /xadrez/
  base: '/xadrez/',
  plugins: [
    react(),
    cspPlugin,
    VitePWA({
      registerType: 'prompt',          // a versão nova só entra quando o usuário aceitar (sem trocar no meio de uma partida)
      injectRegister: false,           // o registro é feito em src/app/pwa.ts
      includeAssets: ['icons/*.png', 'engine/COPYING.txt'],
      manifest: {
        name: 'Professor de Xadrez',
        short_name: 'Xadrez',
        description: 'Jogue, analise e aprenda xadrez com o Stockfish 18 no seu aparelho. Gratuito e offline.',
        lang: 'pt-BR',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#0b1322',
        theme_color: '#0b1322',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        // o motor (7,3 MB) também fica guardado para funcionar offline
        globPatterns: ['**/*.{js,css,html,png,svg,wasm,txt,webmanifest}'],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        // abrir o app usa sempre a cópia guardada (abre na hora, mesmo com sinal fraco); versões novas chegam pelo aviso de atualização
        navigateFallback: 'index.html',
        runtimeCaching: []
      }
    })
  ],
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: true }
});
