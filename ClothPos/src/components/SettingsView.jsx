import { useState } from 'react';
import { isTauri } from '../api/pos';
import PrintLabelService from '../services/printLabel';
import { installQzCertificate } from '../services/qzInstall';

export default function SettingsView({
  settings,
  syncStatus,
  onSave,
  onSync,
  onExportSyncStatus,
  onImportServerEvents,
  onLoginServer,
  onLogoutServer,
  busy,
}) {
  const [fileBusy, setFileBusy] = useState(false);
  const [credentials, setCredentials] = useState({
    username: settings?.username || '',
    password: '',
  });
  const [form, setForm] = useState({
    apiUrl: settings?.apiUrl || 'http://localhost:8001',
    storeId: settings?.storeId || '',
    storeCode: settings?.storeCode || '',
    storeName: settings?.storeName || '',
    cashierName: settings?.cashierName || '',
    username: settings?.username || '',
    qzPrinterName: settings?.qzPrinterName === '127.0.0.1:9100'
      ? ''
      : (settings?.qzPrinterName || PrintLabelService.getQzPrinterName()),
  });
  const [qzPrinters, setQzPrinters] = useState([]);
  const [qzStatus, setQzStatus] = useState('');
  const [qzBusy, setQzBusy] = useState(false);

  function setField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function exportStoreStatus() {
    setFileBusy(true);
    try {
      await onExportSyncStatus();
    } catch {
      // The shared POS state hook displays command failures in the app banner.
    } finally {
      setFileBusy(false);
    }
  }

  async function importServerEvents(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setFileBusy(true);
    try {
      await onImportServerEvents(await file.text());
    } catch {
      // The shared POS state hook displays command failures in the app banner.
    } finally {
      setFileBusy(false);
    }
  }

  async function login() {
    setFileBusy(true);
    try {
      await onLoginServer(credentials);
      setCredentials((current) => ({ ...current, password: '' }));
    } catch {
      // The shared POS state hook displays command failures in the app banner.
    } finally {
      setFileBusy(false);
    }
  }

  async function logout() {
    const confirmed = window.confirm(
      'Sign out and unbind this terminal? You can enroll again with a different store code or leave it blank for Main Storage. Local receipts stay on this device. Unsynced sales must be pushed first.',
    );
    if (!confirmed) return;
    try {
      await onLogoutServer();
    } catch {
      // The shared POS state hook displays command failures in the app banner.
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-space-md">
      <section className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-lg space-y-3">
        <h2 className="font-headline-sm">Terminal profile</h2>
        <p className="font-body-sm text-on-surface-variant">
          Enrolled at first launch. The local POS password is stored only as an Argon2 hash. Cloud sign-in is managed below.
        </p>
        {[
          ['apiUrl', 'ClothStock API URL'],
          ['storeId', 'Store ID (numeric FK)'],
          ['storeCode', 'Store code'],
          ['storeName', 'Store name'],
          ['cashierName', 'Cashier name'],
          ['username', 'Staff username'],
        ].map(([key, label]) => (
          <label key={key} className="flex flex-col gap-1">
            <span className="font-label-sm text-outline uppercase">{label}</span>
            <input
              value={form[key]}
              onChange={(e) => setField(key, e.target.value)}
              className="h-10 px-3 rounded-lg bg-surface-container-low focus:outline-none"
            />
          </label>
        ))}
        <button
          type="button"
          onClick={() => {
            PrintLabelService.setQzPrinterName(form.qzPrinterName);
            onSave(form);
          }}
          className="h-10 px-4 rounded-lg bg-primary text-on-primary font-headline-sm"
        >
          Save settings
        </button>
        <p className="font-body-sm text-on-surface-variant">
          Label printing uses QZ Tray. Connect, then choose a printer. Install certificate so QZ Tray trusts ClothStock.
        </p>
        <label className="flex flex-col gap-1">
          <span className="font-label-sm text-outline uppercase">Printer</span>
          <select
            value={form.qzPrinterName}
            onChange={(event) => {
              const next = event.target.value;
              setField('qzPrinterName', next);
              PrintLabelService.setQzPrinterName(next);
            }}
            className="h-10 px-3 rounded-lg bg-surface-container-low focus:outline-none"
          >
            <option value="">Select a printer</option>
            {qzPrinters.map((name) => (
              <option key={name} value={name}>
                {name === '127.0.0.1:9100' ? 'Network printer (127.0.0.1:9100)' : name}
              </option>
            ))}
          </select>
        </label>
        {qzStatus ? <p className="font-body-sm text-on-surface-variant">{qzStatus}</p> : null}
        <button
          type="button"
          disabled={qzBusy}
          onClick={async () => {
            setQzBusy(true);
            try {
              const status = await PrintLabelService.connectQz();
              const list = status.printers || [];
              setQzPrinters(list);
              const selected = form.qzPrinterName
                && form.qzPrinterName !== '127.0.0.1:9100'
                && list.includes(form.qzPrinterName)
                ? form.qzPrinterName
                : '';
              setField('qzPrinterName', selected);
              PrintLabelService.setQzPrinterName(selected);
              setQzStatus(status.message);
            } catch (err) {
              setQzStatus(err?.message || 'QZ Tray is not running or blocked this app.');
            } finally {
              setQzBusy(false);
            }
          }}
          className="h-10 px-4 rounded-lg border border-outline-variant font-headline-sm disabled:opacity-50"
        >
          {qzBusy ? 'Connecting…' : 'Connect QZ Tray'}
        </button>
        <button
          type="button"
          disabled={qzBusy}
          onClick={async () => {
            setQzBusy(true);
            try {
              setQzStatus(await installQzCertificate(form.apiUrl));
            } catch (err) {
              setQzStatus(err?.message || 'Could not install the QZ Tray certificate.');
            } finally {
              setQzBusy(false);
            }
          }}
          className="h-10 px-4 rounded-lg border border-outline-variant font-headline-sm disabled:opacity-50"
        >
          {qzBusy ? 'Installing…' : 'Install certificate'}
        </button>
      </section>
      <section className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-lg space-y-3">
        <h2 className="font-headline-sm">Background synchronization</h2>
        <p className="font-body-sm text-on-surface-variant">
          Local checkout changes remain queued in SQLite while offline. ClothPos pushes signed events, pulls
          store-scoped server events, and records the applied cursor automatically.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={onSync}
          className="h-10 px-4 rounded-lg bg-primary text-on-primary font-headline-sm disabled:opacity-50"
        >
          {busy ? 'Syncing…' : 'Sync now'}
        </button>
        <div className="font-label-md text-on-surface-variant space-y-1 pt-2 border-t border-outline-variant/20">
          <p>Initialized: {settings?.initialized ? 'yes' : 'no'}</p>
          <p>Auth token on disk: {settings?.hasToken ? 'yes' : 'no'}</p>
          <p>Synced tax rate: <span className="font-mono font-semibold">{settings?.taxRatePercent ?? '0'}%</span></p>
          <p>Pending business events: {syncStatus?.pendingEvents ?? 0}</p>
          {syncStatus?.lastSyncedAt && <p>Last sync: {syncStatus.lastSyncedAt}</p>}
          {syncStatus?.syncing && <p>Sync in progress</p>}
          {syncStatus?.lastError && <p className="text-error">{syncStatus.lastError}</p>}
        </div>
        <div className="space-y-2 border-t border-outline-variant/20 pt-3">
          <h3 className="font-headline-sm">Store enrollment</h3>
          <p className="font-body-sm text-on-surface-variant">
            Sign out to pick another retail store or Main Storage. Sync pending sales first.
          </p>
          {settings?.initialized ? (
            <button
              type="button"
              onClick={logout}
              disabled={fileBusy || busy}
              className="min-h-10 rounded-lg border border-outline-variant px-3 font-label-md hover:bg-surface-container-low disabled:opacity-50"
            >
              Sign out and change store
            </button>
          ) : null}
          {!settings?.hasToken && !settings?.initialized ? (
            <p className="font-body-sm text-on-surface-variant">
              This terminal is not enrolled. Finish onboarding to bind a store.
            </p>
          ) : null}
          {!settings?.hasToken && settings?.initialized ? (
            <>
              <label className="flex flex-col gap-1">
                <span className="font-label-sm text-outline uppercase">Username</span>
                <input
                  value={credentials.username}
                  onChange={(event) => setCredentials((current) => ({
                    ...current,
                    username: event.target.value,
                  }))}
                  className="h-10 px-3 rounded-lg bg-surface-container-low focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label-sm text-outline uppercase">Password</span>
                <input
                  type="password"
                  value={credentials.password}
                  onChange={(event) => setCredentials((current) => ({
                    ...current,
                    password: event.target.value,
                  }))}
                  className="h-10 px-3 rounded-lg bg-surface-container-low focus:outline-none"
                />
              </label>
              <button
                type="button"
                onClick={login}
                disabled={fileBusy || !credentials.username || !credentials.password}
                className="min-h-10 rounded-lg bg-primary px-3 font-label-md text-on-primary disabled:opacity-50"
              >
                Sign in to ClothStock
              </button>
            </>
          ) : null}
        </div>
        <div className="space-y-2 border-t border-outline-variant/20 pt-3">
          <h3 className="font-headline-sm">Manual offline transfer</h3>
          <p className="font-body-sm text-on-surface-variant">
            Choose where to save the signed store export. After ClothStock processes it, import the returned server events JSON here so pending sales are marked synced.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportStoreStatus}
              disabled={!isTauri() || fileBusy}
              className="min-h-10 rounded-lg border border-outline-variant px-3 font-label-md hover:bg-surface-container-low disabled:opacity-50"
            >
              Export store JSON
            </button>
            <label className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-outline-variant px-3 font-label-md hover:bg-surface-container-low has-[:disabled]:opacity-50">
              Import server events JSON
              <input
                type="file"
                accept="application/json,.json"
                disabled={!isTauri() || fileBusy}
                onChange={importServerEvents}
                className="sr-only"
              />
            </label>
          </div>
          {!isTauri() && (
            <p className="font-body-sm text-on-surface-variant">
              File-based sync controls are available in the installed ClothPos app.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
