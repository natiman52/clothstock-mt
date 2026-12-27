import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from '../context';
import { fetchServerEventExport, importStoreSyncExport } from '../api/sync';
import { saveJsonFile } from '../utils/saveJson';

async function readJsonFile(file, expectedType, t) {
  if (!file) return null;
  let document;
  try {
    document = JSON.parse(await file.text());
  } catch {
    throw new Error(t('settings.invalidJson'));
  }
  if (document?.file_type !== expectedType) {
    throw new Error(t('settings.expectedFile', { type: expectedType }));
  }
  return document;
}

export default function SyncExportPage({ embedded = false }) {
  const { t } = useTranslation();
  const { storesList } = useStore();
  const [storeId, setStoreId] = useState('all');
  const [events, setEvents] = useState(null);
  const [syncResult, setSyncResult] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState([]);
  const [skippedEvents, setSkippedEvents] = useState([]);
  const [busy, setBusy] = useState(false);

  function clearFeedback() {
    setFeedback(null);
    setError('');
    setWarnings([]);
    setSkippedEvents([]);
  }

  const message = feedback?.type === 'loaded'
    ? t('settings.loadedEvents', { count: feedback.count })
    : feedback?.type === 'import'
      ? t('settings.importResult', {
        processed: feedback.processed,
        skipped: feedback.skippedCount ? t('settings.skippedSuffix', { count: feedback.skippedCount }) : '',
      })
      : '';

  async function exportEvents() {
    setBusy(true);
    clearFeedback();
    try {
      const document = await fetchServerEventExport(storeId);
      setEvents(document);
      setFeedback({ type: 'loaded', count: document.count });
    } catch (requestError) {
      setError(requestError.message || t('settings.loadEventsFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function importStoreExport(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    clearFeedback();
    try {
      const document = await readJsonFile(file, 'clothstock.store-export', t);
      const response = await importStoreSyncExport(document);
      setSyncResult(response);
      setWarnings(response.errors || []);
      setSkippedEvents(response.skipped_events || []);
      const skippedCount = response.skipped_events?.length || 0;
      setFeedback({
        type: 'import',
        processed: response.processed_count,
        skippedCount,
      });
    } catch (requestError) {
      setError(requestError.message || t('settings.importFailed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-space-md">
      {!embedded && (
        <header className="space-y-1">
          <p className="font-label-sm text-outline uppercase tracking-wider">{t('settings.ownerTools')}</p>
          <h1 className="font-headline-lg text-on-surface">{t('settings.syncTitle')}</h1>
          <p className="font-body-md text-on-surface-variant">
            {t('settings.syncHint')}
          </p>
        </header>
      )}
      {embedded && (
        <header className="space-y-1">
          <h2 className="font-headline-md text-on-surface">{t('settings.syncTitle')}</h2>
          <p className="font-body-sm text-on-surface-variant">
            {t('settings.syncHint')}
          </p>
        </header>
      )}

      {message && (
        <div role="status" className="rounded-lg bg-[#ecfdf5] p-space-sm text-[#047857]">
          {message}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg bg-error-container p-space-sm text-on-error-container">
          {error}
        </div>
      )}

      <section className="rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-space-lg space-y-space-md">
        <div>
          <h2 className="font-headline-md">{t('settings.exportTitle')}</h2>
          <p className="mt-1 font-body-sm text-on-surface-variant">
            {t('settings.exportHint')}
          </p>
        </div>
        <div className="flex flex-col gap-space-sm sm:flex-row sm:items-end">
          <label className="flex min-w-56 flex-col gap-1">
            <span className="font-label-sm text-outline uppercase">{t('common.store')}</span>
            <select
              value={storeId}
              onChange={(event) => {
                setStoreId(event.target.value);
                setEvents(null);
              }}
              className="h-10 rounded-lg border border-outline-variant bg-surface px-3 text-on-surface"
            >
              <option value="all">{t('common.allStores')}</option>
              <option value="storage">{t('nav.centralStorage')}</option>
              {storesList.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name} ({store.code})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={exportEvents}
            disabled={busy}
            className="h-10 rounded-lg bg-primary px-4 font-headline-sm text-on-primary disabled:opacity-50"
          >
            {busy ? t('common.working') : t('settings.loadEvents')}
          </button>
          {events && (
            <button
              type="button"
              onClick={() => saveJsonFile(events, 'clothstock-server-event-export.json')}
              className="h-10 rounded-lg border border-outline-variant px-4 font-headline-sm text-on-surface hover:bg-surface-container-low"
            >
              {t('settings.downloadJson', { count: events.count })}
            </button>
          )}
        </div>
        {events && (
          <div className="overflow-x-auto rounded-lg border border-outline-variant/30">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{t('settings.previewCaption')}</caption>
              <thead className="bg-surface-container-low text-on-surface-variant">
                <tr>
                  <th scope="col" className="p-3">{t('settings.sequence')}</th>
                  <th scope="col" className="p-3">{t('common.store')}</th>
                  <th scope="col" className="p-3">{t('settings.event')}</th>
                  <th scope="col" className="p-3">{t('settings.created')}</th>
                </tr>
              </thead>
              <tbody>
                {events.events.slice(0, 10).map((item) => (
                  <tr key={item.seq_id} className="border-t border-outline-variant/20">
                    <td className="p-3 font-mono">{item.seq_id}</td>
                    <td className="p-3">{item.store_id ?? t('common.global')}</td>
                    <td className="p-3">{item.event_type}</td>
                    <td className="p-3">{new Date(item.created_at).toLocaleString()}</td>
                  </tr>
                ))}
                {events.events.length === 0 && (
                  <tr>
                    <td colSpan="4" className="p-4 text-center text-on-surface-variant">
                      {t('settings.noEvents')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {events.count > 10 && (
              <p className="border-t border-outline-variant/20 p-3 text-sm text-on-surface-variant">
                {t('settings.showingEvents', { count: events.count })}
              </p>
            )}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-space-lg space-y-3">
        <h2 className="font-headline-md">{t('settings.processTitle')}</h2>
        <p className="font-body-sm text-on-surface-variant">
          {t('settings.processHint')}
        </p>
        <label className="inline-flex min-h-10 cursor-pointer items-center rounded-lg bg-primary px-4 font-headline-sm text-on-primary hover:opacity-90">
          {busy ? t('common.working') : t('settings.selectExport')}
          <input
            type="file"
            accept="application/json,.json"
            disabled={busy}
            onChange={importStoreExport}
            className="sr-only"
          />
        </label>
        {skippedEvents.length > 0 && (
          <div role="status" className="rounded-lg bg-amber-100 p-3 text-amber-900 text-sm">
            <p className="font-headline-sm">{t('settings.skippedTitle', { count: skippedEvents.length })}</p>
            <ul className="mt-1 list-disc pl-5 space-y-0.5">
              {skippedEvents.map((item, index) => (
                <li key={`${item.event_id || 'skip'}-${index}`}>
                  <span className="font-mono font-semibold">{item.receipt_number || item.sale_id}</span>:{' '}
                  {item.message || item.reason} ({t('settings.remainingCredit', { amount: item.amount_on_credit })})
                </li>
              ))}
            </ul>
          </div>
        )}
        {warnings.length > 0 && (
          <div role="status" className="rounded-lg bg-error-container p-3 text-on-error-container">
            <p className="font-headline-sm">{t('settings.notAccepted')}</p>
            <ul className="mt-1 list-disc pl-5">
              {warnings.map((item, index) => (
                <li key={`${item.event_id || 'event'}-${index}`}>
                  {item.event_id ? `${item.event_id}: ` : ''}{item.error || t('settings.unknownEvent')}
                </li>
              ))}
            </ul>
          </div>
        )}
        {syncResult && (
          <div className="space-y-2 rounded-lg bg-surface-container-low p-3">
            <p className="font-body-sm">
              {t('settings.cursor', { from: syncResult.after_seq, to: syncResult.latest_seq, count: syncResult.count })}
              {Array.isArray(syncResult.acked_event_ids) ? t('settings.acked', { count: syncResult.acked_event_ids.length }) : ''}
            </p>
            <button
              type="button"
              onClick={() => saveJsonFile(syncResult, `clothstock-server-events-${syncResult.store_id}.json`)}
              className="min-h-10 rounded-lg border border-outline-variant px-4 font-headline-sm hover:bg-surface-container"
            >
              {t('settings.saveEvents')}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
