import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../api/client';
import { formatApiError } from '../utils/apiError';
import { BarcodeMark } from '../utils/ean13Barcode';
import VariantIdentity from '../components/catalog/VariantIdentity';
import {
  buildLabelPdfBlob,
  buildZpl,
  downloadText,
  normalizeLabel,
  openPdfBlob,
} from '../utils/labelPrint';
import PrintLabel from '../components/catalog/PrintLabel';
import PrintLabelService from '../services/printLabel';
import formatMoney from '../utils/formatMoney';

export default function BarcodesPage() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [printer, setPrinter] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['generated-barcodes'],
    queryFn: () => apiClient.get('/api/barcodes/queue/'),
  });

  useEffect(() => {
    PrintLabelService.status().then(setPrinter).catch(() => setPrinter(null));
  }, [i18n.language]);

  const rows = useMemo(() => {
    const list = Array.isArray(data) ? data : (data?.results || []);
    return list.filter((row) => row.barcode_source === 'GENERATED' && row.barcode_status === 'GENERATED');
  }, [data]);

  const selectedRows = rows.filter((row) => selected.has(row.id));
  const labels = selectedRows.map(normalizeLabel);

  function toggle(id) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function printPdf() {
    if (!selectedRows.length) {
      setError(t('barcodes.selectToPrint'));
      return;
    }
    setError('');
    openPdfBlob(buildLabelPdfBlob(labels));
    setNotice(t('barcodes.pdfOpened'));
    setConfirmOpen(true);
  }

  async function confirmPrinted(didPrint) {
    setConfirmOpen(false);
    if (!didPrint) {
      setNotice(t('barcodes.printCancelled'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await apiClient.post('/api/barcodes/printed/', {
        variant_ids: selectedRows.map((row) => row.id),
      });
      setSelected(new Set());
      setNotice(t('barcodes.markedPrinted', { count: result.printed_count }));
      await queryClient.invalidateQueries({ queryKey: ['generated-barcodes'] });
      await queryClient.invalidateQueries({ queryKey: ['variants'] });
    } catch (err) {
      setError(formatApiError(err, t('barcodes.confirmFailed')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-5xl w-full mx-auto pb-24 space-y-space-md">
      <div className="print:hidden">
        <p className="font-label-sm uppercase tracking-wider text-secondary font-semibold">{t('barcodes.kicker')}</p>
        <h1 className="font-headline-lg text-on-surface mt-0.5">{t('barcodes.title')}</h1>
        <p className="text-sm text-on-surface-variant mt-1">
          {t('barcodes.subtitle')}
        </p>
      </div>

      {error && <p className="print:hidden rounded-lg bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {notice && <p className="print:hidden rounded-lg bg-[#ecfdf5] p-3 text-sm text-[#047857]">{notice}</p>}

      <div className="print:hidden bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-3 sm:p-4 space-y-2">
        <p className="text-sm font-semibold">{t('barcodes.thermal')}</p>
        <p className="text-sm text-on-surface-variant">
          {printer?.available
            ? printer.message || t('barcodes.ready', { target: printer.target })
            : printer?.message || t('barcodes.qzDisconnected')}
        </p>
        <Link to="/backend/settings" className="inline-flex h-10 items-center px-3 rounded-lg border border-outline-variant/50 text-sm font-semibold">
          {t('barcodes.qzSettings')}
        </Link>
      </div>

      <div className="print:hidden flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelected(new Set(rows.map((row) => row.id)))}
          className="h-10 px-3 rounded-lg border border-outline-variant/50 text-sm font-semibold cursor-pointer"
        >
          {t('barcodes.selectAll')}
        </button>
        <PrintLabel
          items={selectedRows}
          disabled={busy}
          onBusyChange={(next) => {
            setBusy(next);
            if (next) setError('');
          }}
          onSuccess={(result) => {
            setPrinter(result.printer);
            setNotice(t('barcodes.printedVia', {
              method: result.method,
              target: result.printer?.target || t('barcodes.thePrinter'),
            }));
            setConfirmOpen(true);
          }}
          onError={(err) => setError(formatApiError(err, err.message || t('barcodes.sendFailed')))}
        />
        <button
          type="button"
          onClick={printPdf}
          disabled={!selectedRows.length || busy}
          className="h-10 px-3 rounded-lg border border-outline-variant/50 text-sm font-semibold disabled:opacity-50 cursor-pointer"
        >
          {t('barcodes.pdfFallback')}
        </button>
        <button
          type="button"
          onClick={() => {
            if (!labels.length) {
              setError(t('barcodes.selectToExport'));
              return;
            }
            downloadText('barcode-labels.zpl', buildZpl(labels));
            setNotice(t('barcodes.zplDownloaded'));
          }}
          disabled={!labels.length}
          className="h-10 px-3 rounded-lg border border-outline-variant/50 text-sm font-semibold disabled:opacity-50 cursor-pointer"
        >
          {t('barcodes.downloadZpl')}
        </button>
      </div>

      <div className="print:hidden bg-surface-container-lowest rounded-xl border border-outline-variant/30 overflow-hidden">
        {isLoading ? (
          <p className="p-6 text-sm text-on-surface-variant">{t('barcodes.loading')}</p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-on-surface-variant">{t('barcodes.empty')}</p>
        ) : (
          <table className="w-full text-left">
            <thead className="bg-surface-container-low text-[11px] uppercase text-on-surface-variant">
              <tr>
                <th className="p-3 w-10" />
                <th className="p-3">{t('common.sku')}</th>
                <th className="p-3">{t('common.sizeColor')}</th>
                <th className="p-3">{t('common.priceErn')}</th>
                <th className="p-3">{t('common.barcode')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-outline-variant/15">
                  <td className="p-3">
                    <input type="checkbox" checked={selected.has(row.id)} onChange={() => toggle(row.id)} />
                  </td>
                  <td className="p-3">
                    <VariantIdentity name={row.product_name} sku={row.sku} compact />
                  </td>
                  <td className="p-3 font-mono text-sm">{row.size} / {row.color}</td>
                  <td className="p-3 font-mono text-sm">{formatMoney(row.price)}</td>
                  <td className="p-3 font-mono text-sm">{row.barcode}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <section className="barcode-print-sheet hidden print:grid grid-cols-2 gap-6">
        {(selectedRows.length ? selectedRows : rows).map((row) => (
          <article key={row.id} className="border border-black p-4 break-inside-avoid">
            <p className="text-sm font-semibold">{row.product_name}</p>
            <p className="text-xs font-mono">{row.sku} · {row.size} / {row.color} · {formatMoney(row.price)}</p>
            <div className="mt-2 flex justify-center">
              <BarcodeMark value={row.barcode} />
            </div>
          </article>
        ))}
      </section>

      {confirmOpen && (
        <div className="print:hidden fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-xl p-space-lg max-w-md space-y-3 shadow-xl">
            <h2 className="font-headline-sm font-semibold">{t('barcodes.confirmTitle')}</h2>
            <p className="text-sm text-on-surface-variant">
              {t('barcodes.confirmBody')}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => confirmPrinted(false)} className="h-10 px-4 rounded-lg border text-sm font-semibold cursor-pointer">
                {t('barcodes.keepQueue')}
              </button>
              <button type="button" onClick={() => confirmPrinted(true)} className="h-10 px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold cursor-pointer">
                {t('barcodes.markPrinted')}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
