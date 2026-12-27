import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HashRouter, Navigate, Route, Routes, useNavigate } from 'react-router';
import { pos } from './api/pos';
import App from './App';
import CheckoutPage from './pages/CheckoutPage';
import CatalogBrowsePage from './pages/CatalogBrowsePage';
import OnboardingPage from './pages/OnboardingPage';
import SalesPage from './pages/SalesPage';
import SaleDetailPage from './pages/SaleDetailPage';
import SettingsPage from './pages/SettingsPage';
import BarcodesPage from './pages/BarcodesPage';

function OnboardingRoute() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState({ type: 'checking' });

  useEffect(() => {
    let active = true;
    setStatus({ type: 'checking' });

    pos('is_initialized')
      .then(({ initialized }) => {
        if (!active) return;
        if (initialized) {
          navigate('/', { replace: true });
          return;
        }
        setStatus({ type: 'ready' });
      })
      .catch((err) => {
        if (active) {
          setStatus({
            type: 'error',
            message: err?.message || t('app.setupFailed'),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [attempt, navigate]);

  if (status.type === 'checking') {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <span className="font-label-sm text-on-surface-variant tracking-wider uppercase font-semibold">
          {t('app.checking')}
        </span>
      </div>
    );
  }

  if (status.type === 'error') {
    return (
      <main className="min-h-screen bg-surface flex flex-col items-center justify-center gap-space-md p-space-lg">
        <p className="font-body-md text-error">{status.message}</p>
        <button
          type="button"
          onClick={() => setAttempt((value) => value + 1)}
          className="rounded-lg bg-primary px-space-lg py-space-sm text-on-primary"
        >
          {t('app.retry')}
        </button>
      </main>
    );
  }

  return <OnboardingPage />;
}

export default function AppRouter() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<App />}>
          <Route index element={<Navigate to="checkout" replace />} />
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="sales" element={<SalesPage />} />
          <Route path="sales/:saleId" element={<SaleDetailPage />} />
          <Route path="products" element={<CatalogBrowsePage kind="products" />} />
          <Route path="variants" element={<CatalogBrowsePage kind="variants" />} />
          <Route path="categories" element={<CatalogBrowsePage kind="categories" />} />
          <Route path="barcodes" element={<BarcodesPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="checkout" replace />} />
        </Route>
        <Route path="/onboarding" element={<OnboardingRoute />} />
      </Routes>
    </HashRouter>
  );
}
