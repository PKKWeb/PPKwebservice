import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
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
            backgroundColor: '#050607',
            color: '#33ff66',
            fontFamily: "'Courier New', Courier, monospace",
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            letterSpacing: '0.12em',
          }}
        >
          BOOTING CYBERDECK // SIMSALES...
        </div>
      }
    >
      <SimSalesPage />
    </Suspense>
  ) : (
    <App />
  )
);
