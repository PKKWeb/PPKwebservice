import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import '@chatscope/chat-ui-kit-styles/dist/default/styles.min.css';
import './index.css';
import { isSimSalesPath } from './simsales/simSalesEngine.ts';
import { ConfirmProvider } from './components/ConfirmDialog.tsx';
import { registerSW } from 'virtual:pwa-register';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({ immediate: true });
}

const SimSalesPage = lazy(() =>
  import('./simsales/SimSalesPage.tsx').then((m) => ({ default: m.SimSalesPage }))
);

const DocsLibApp = lazy(() =>
  import('./docslib/DocsLibApp.tsx').then((m) => ({ default: m.DocsLibApp }))
);

const pathname = window.location.pathname;
const isSimSales = isSimSalesPath(pathname);
const isDocsLib = pathname === '/docslib' || pathname.startsWith('/docslib/');

createRoot(document.getElementById('root')!).render(
  isDocsLib ? (
    <Suspense
      fallback={
        <div
          style={{
            minHeight: '100vh',
            backgroundColor: '#111214',
            color: '#E7E8EA',
            fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif",
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '14px',
            fontWeight: 500,
          }}
        >
          Завантаження бази знань…
        </div>
      }
    >
      <DocsLibApp />
    </Suspense>
  ) : isSimSales ? (
    <Suspense
      fallback={
        <div
          style={{
            minHeight: '100vh',
            backgroundColor: '#EEEFE9',
            color: '#111111',
            fontFamily: "'Outfit', 'Plus Jakarta Sans', sans-serif",
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '15px',
            fontWeight: 600,
          }}
        >
          Завантаження симулятора змін /simsales…
        </div>
      }
    >
      <ConfirmProvider>
        <SimSalesPage />
      </ConfirmProvider>
    </Suspense>
  ) : (
    <ConfirmProvider>
      <App />
    </ConfirmProvider>
  )
);
