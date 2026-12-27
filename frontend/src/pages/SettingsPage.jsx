import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../api/client';
import { formatApiError } from '../utils/apiError';
import { useAuth } from '../context';
import SyncExportPage from './SyncExportPage';
import PrintLabelService from '../services/printLabel';
import { installQzCertificate } from '../services/qzInstall';

export default function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { isOwner } = useAuth();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['org-settings'],
    queryFn: () => apiClient.get('/api/settings/'),
  });
  const [rate, setRate] = useState('');
  const [qzPrinter, setQzPrinter] = useState(() => {
    const stored = PrintLabelService.getQzPrinterName();
    return stored === '127.0.0.1:9100' ? '' : stored;
  });
  const [printers, setPrinters] = useState([]);
  const [printer, setPrinter] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState('');

  const current = data?.tax_rate_percent ?? '0';
  const noticeText = (() => {
    if (!notice) return '';
    if (notice.key === 'settings.qzSetupOpened') {
      const downloadKey = notice.params?.platform === 'windows'
        ? 'settings.qzDownloadedWindows'
        : notice.params?.platform === 'macos'
          ? 'settings.qzDownloadedMac'
          : 'settings.qzDownloadedLinux';
      return t('settings.qzSetupOpened', {
        message: t(downloadKey, { filename: notice.params?.filename }),
      });
    }
    return t(notice.key, notice.params);
  })();

  useEffect(() => {
    if (!printer) return undefined;
    let cancelled = false;
    PrintLabelService.status()
      .then((status) => {
        if (!cancelled) setPrinter((currentPrinter) => (currentPrinter ? { ...status, target: currentPrinter.target } : currentPrinter));
      })
      .catch(() => {
        if (!cancelled) setPrinter(null);
      });
    return () => {
      cancelled = true;
    };
  }, [i18n.language]);

  async function saveTax(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice(null);
    const nextValue = Number(rate === '' ? current : rate);
    if (Number.isNaN(nextValue) || nextValue < 0 || nextValue > 100) {
      setError(t('settings.taxRange'));
      setBusy(false);
      return;
    }
    try {
      await apiClient.patch('/api/settings/', { tax_rate_percent: nextValue });
      await queryClient.invalidateQueries({ queryKey: ['org-settings'] });
      setRate('');
      setNotice({ key: 'settings.taxSaved' });
    } catch (err) {
      setError(formatApiError(err, t('settings.taxFailed')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-4xl w-full mx-auto pb-24 space-y-space-lg">
      <div>
        <p className="font-label-sm uppercase tracking-wider text-secondary font-semibold">{t('settings.kicker')}</p>
        <h1 className="font-headline-lg text-on-surface mt-0.5">{t('settings.title')}</h1>
        <p className="text-sm text-on-surface-variant mt-1">
          {t('settings.subtitle')}
        </p>
      </div>

      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-lg">
        <h2 className="font-headline-md">{t('settings.currency')}</h2>
        <p className="mt-1 font-body-sm text-on-surface-variant">
          {t('settings.currencyHint')}
        </p>
        <span className="block font-mono text-lg mt-2">{data?.currency_code || 'ERN'}</span>
      </div>

      {error && <p className="rounded-lg bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {noticeText && <p className="rounded-lg bg-[#ecfdf5] p-3 text-sm text-[#047857]">{noticeText}</p>}

      {isOwner && <form onSubmit={saveTax} className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-lg space-y-3">
        <div>
          <h2 className="font-headline-md">{t('settings.taxRate')}</h2>
          <p className="mt-1 font-body-sm text-on-surface-variant">
            {t('settings.taxHint')}
          </p>
        </div>
        <label className="block text-sm font-semibold">
          {t('settings.currentRate')}
          <span className="block font-mono text-lg mt-1">{isLoading ? '…' : `${current}%`}</span>
        </label>
        <label className="block text-sm font-semibold">
          {t('settings.newTax')}
          <input
            type="number"
            min="0"
            step="0.001"
            value={rate}
            onChange={(event) => setRate(event.target.value)}
            placeholder={String(current)}
            className="mt-1 w-full h-11 px-3 rounded-lg bg-surface-container-low font-mono"
          />
        </label>
        <button type="submit" disabled={busy} className="h-11 px-6 rounded-lg bg-primary text-on-primary font-semibold disabled:opacity-50">
          {busy ? t('common.saving') : t('settings.saveTax')}
        </button>
      </form>}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const saved = PrintLabelService.setQzPrinterName(qzPrinter);
          setQzPrinter(saved);
          setNotice({ key: 'settings.printerSaved', params: { target: saved } });
        }}
        className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-lg space-y-3"
      >
        <div>
          <h2 className="font-headline-md">{t('settings.thermal')}</h2>
          <p className="mt-1 font-body-sm text-on-surface-variant">
            {t('settings.thermalHint')}
          </p>
        </div>
        <p className="text-sm text-on-surface-variant">
          {printer?.message || t('settings.qzNotConnected')}
        </p>
        <label className="block text-sm font-semibold">
          {t('settings.printer')}
          <select
            value={qzPrinter}
            onChange={(event) => {
              const next = event.target.value;
              setQzPrinter(next);
              PrintLabelService.setQzPrinterName(next);
            }}
            className="mt-1 w-full h-11 px-3 rounded-lg bg-surface-container-low"
          >
            <option value="">{t('settings.selectPrinter')}</option>
            {printers.map((name) => (
              <option key={name} value={name}>
                {name === '127.0.0.1:9100' ? t('settings.networkPrinter') : name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={busy}
            className="h-11 px-4 rounded-lg border border-outline-variant/50 text-sm font-semibold disabled:opacity-50"
          >
            {t('settings.savePrinter')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              setNotice(null);
              try {
                const status = await PrintLabelService.connectQz();
                const list = status.printers || [];
                setPrinters(list);
                const selected = qzPrinter && qzPrinter !== '127.0.0.1:9100' && list.includes(qzPrinter)
                  ? qzPrinter
                  : '';
                setQzPrinter(selected);
                PrintLabelService.setQzPrinterName(selected);
                setPrinter({ ...status, target: selected });
                setNotice(null);
              } catch (err) {
                setError(formatApiError(err, err.message || t('settings.qzBlocked')));
              } finally {
                setBusy(false);
              }
            }}
            className="h-11 px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold disabled:opacity-50"
          >
            {t('settings.connectQz')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              setNotice(null);
              try {
                const setup = await installQzCertificate();
                setNotice({ key: 'settings.qzSetupOpened', params: setup });
              } catch (err) {
                setError(formatApiError(err, err.message || t('settings.certFailed')));
              } finally {
                setBusy(false);
              }
            }}
            className="h-11 px-4 rounded-lg border border-outline-variant/50 text-sm font-semibold disabled:opacity-50"
          >
            {t('settings.installCert')}
          </button>
        </div>
      </form>

      {isOwner && <SyncExportPage embedded />}
    </main>
  );
}
