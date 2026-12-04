import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../api/client';
import { formatApiError } from '../utils/apiError';
import { useAuth } from '../context';
import SyncExportPage from './SyncExportPage';
import PrintLabelService from '../services/printLabel';
import { installQzCertificate } from '../services/qzInstall';

export default function SettingsPage() {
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
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const current = data?.tax_rate_percent ?? '0';

  async function saveTax(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const nextValue = Number(rate === '' ? current : rate);
    if (Number.isNaN(nextValue) || nextValue < 0 || nextValue > 100) {
      setError('Tax rate must be between 0% and 100%.');
      setBusy(false);
      return;
    }
    try {
      await apiClient.patch('/api/settings/', { tax_rate_percent: nextValue });
      await queryClient.invalidateQueries({ queryKey: ['org-settings'] });
      setRate('');
      setNotice('Tax rate saved. New sales use this rate; past receipts keep their snapshot.');
    } catch (err) {
      setError(formatApiError(err, 'Could not save the tax rate.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-4xl w-full mx-auto pb-24 space-y-space-lg">
      <div>
        <p className="font-label-sm uppercase tracking-wider text-secondary font-semibold">Settings</p>
        <h1 className="font-headline-lg text-on-surface mt-0.5">Organization & sync</h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Tax and other organization defaults live here with store synchronization tools. All prices are in ERN.
        </p>
      </div>

      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-lg">
        <h2 className="font-headline-md">Currency</h2>
        <p className="mt-1 font-body-sm text-on-surface-variant">
          Catalog, sales, credit, and analytics amounts are Eritrean Nakfa.
        </p>
        <span className="block font-mono text-lg mt-2">{data?.currency_code || 'ERN'}</span>
      </div>

      {error && <p className="rounded-lg bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {notice && <p className="rounded-lg bg-[#ecfdf5] p-3 text-sm text-[#047857]">{notice}</p>}

      {isOwner && <form onSubmit={saveTax} className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-lg space-y-3">
        <div>
          <h2 className="font-headline-md">Tax rate</h2>
          <p className="mt-1 font-body-sm text-on-surface-variant">
            Applied at checkout after discounts. Each sale stores the rate used so history stays accurate.
          </p>
        </div>
        <label className="block text-sm font-semibold">
          Current rate
          <span className="block font-mono text-lg mt-1">{isLoading ? '…' : `${current}%`}</span>
        </label>
        <label className="block text-sm font-semibold">
          New tax percent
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
          {busy ? 'Saving…' : 'Save tax rate'}
        </button>
      </form>}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const saved = PrintLabelService.setQzPrinterName(qzPrinter);
          setQzPrinter(saved);
          setNotice(`Saved printer target ${saved}.`);
        }}
        className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-lg space-y-3"
      >
        <div>
          <h2 className="font-headline-md">Thermal printer</h2>
          <p className="mt-1 font-body-sm text-on-surface-variant">
            Labels print through QZ Tray as raw ZPL. Connect, then choose a printer from the list.
            On each computer, install QZ Tray and press Install certificate so this site is trusted.
          </p>
        </div>
        <p className="text-sm text-on-surface-variant">
          {printer?.message || 'QZ Tray is not connected.'}
        </p>
        <label className="block text-sm font-semibold">
          Printer
          <select
            value={qzPrinter}
            onChange={(event) => {
              const next = event.target.value;
              setQzPrinter(next);
              PrintLabelService.setQzPrinterName(next);
            }}
            className="mt-1 w-full h-11 px-3 rounded-lg bg-surface-container-low"
          >
            <option value="">Select a printer</option>
            {printers.map((name) => (
              <option key={name} value={name}>
                {name === '127.0.0.1:9100' ? 'Network printer (127.0.0.1:9100)' : name}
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
            Save printer target
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              setNotice('');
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
                setNotice(status.message);
              } catch (err) {
                setError(formatApiError(err, err.message || 'QZ Tray is not running or blocked this site.'));
              } finally {
                setBusy(false);
              }
            }}
            className="h-11 px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold disabled:opacity-50"
          >
            Connect QZ Tray
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              setNotice('');
              try {
                setNotice(await installQzCertificate());
              } catch (err) {
                setError(formatApiError(err, err.message || 'Could not start the QZ certificate installer.'));
              } finally {
                setBusy(false);
              }
            }}
            className="h-11 px-4 rounded-lg border border-outline-variant/50 text-sm font-semibold disabled:opacity-50"
          >
            Install certificate
          </button>
        </div>
      </form>

      {isOwner && <SyncExportPage embedded />}
    </main>
  );
}
