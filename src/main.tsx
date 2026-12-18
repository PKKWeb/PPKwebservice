import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import '@chatscope/chat-ui-kit-styles/dist/default/styles.min.css';
import './index.css';
import { isSimSalesPath } from './simsales/simSalesEngine.ts';

const SimSalesPage = lazy(() =>
  import('./simsales/SimSalesPage.tsx').then((m) => ({ default: m.SimSalesPage }))
);

const isSimSales = isSimSalesPath(window.location.pathname);

createRoot(document.getElementById('root')!).render(
  isSimSales ? (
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
      <SimSalesPage />
    </Suspense>
  ) : (
    <App />
  )
);
