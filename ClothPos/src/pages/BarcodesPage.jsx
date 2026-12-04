import { useEffect, useState } from 'react';
import { pos } from '../api/pos';
import { BarcodeMark } from '../utils/ean13Barcode.jsx';
import {
  buildLabelPdfBlob,
  buildZpl,
  downloadText,
  normalizeLabel,
  openPdfBlob,
} from '../utils/labelPrint';
import PrintLabel from '../components/PrintLabel';
import PrintLabelService from '../services/printLabel';
import formatMoney from '../utils/formatMoney.js';

export default function BarcodesPage() {
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(() => new Set());
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [printer, setPrinter] = useState(null);

  async function load() {
    const list = await pos('list_generated_barcodes');
    setRows(list);
  }

  async function refreshPrinter() {
    try {
      setPrinter(await PrintLabelService.status());
    } catch {
      setPrinter({ available: false, method: 'none', target: '', message: 'No thermal printer detected.' });
    }
  }

  useEffect(() => {
    load().catch((err) => setError(err.message || 'Could not load generated barcodes.'));
    refreshPrinter();
  }, []);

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
      setError('Select generated barcodes to print.');
      return;
    }
    setError('');
    openPdfBlob(buildLabelPdfBlob(labels));
    setNotice('Opened a print-ready PDF sheet. Use a standard printer if no thermal printer is available.');
    setConfirmOpen(true);
  }

  async function confirmPrinted(didPrint) {
    setConfirmOpen(false);
    if (!didPrint) {
      setNotice('Print cancelled. Labels were not marked printed.');
      return;
    }
    setBusy(true);
    try {
      const count = await pos('confirm_barcodes_printed', {
        variantIds: selectedRows.map((row) => row.id),
      });
      setNotice(`Marked ${count} barcode(s) printed. They will sync as BARCODE_PRINTED.`);
      setSelected(new Set());
      await load();
    } catch (err) {
      setError(err.message || 'Could not confirm printed labels.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-space-md">
      <div className="print:hidden">
        <h1 className="font-headline-lg">Print generated barcodes</h1>
        <p className="text-sm text-on-surface-variant">
          Raw ZPL is sent through QZ Tray on this computer. Install QZ Tray, trust the ClothStock certificate, then print.
        </p>
        <p className="text-sm text-on-surface-variant mt-1">
          {printer?.available
            ? printer.message || `Ready: ${printer.target}`
            : printer?.message || 'QZ Tray is not connected. Open Settings, then print or use PDF.'}
        </p>
      </div>
      {error && <p className="print:hidden rounded-lg bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {notice && <p className="print:hidden rounded-lg bg-[#ecfdf5] p-3 text-sm text-[#047857]">{notice}</p>}
      <div className="print:hidden flex flex-wrap gap-2">
        <button type="button" onClick={() => setSelected(new Set(rows.map((row) => row.id)))} className="h-10 px-3 rounded-lg border text-sm font-semibold">
          Select all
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
            setNotice(`Sent ZPL through QZ Tray to ${result.printer?.target || 'the printer'}. Confirm after the labels come out.`);
            setConfirmOpen(true);
          }}
          onError={(err) => setError(err.message || 'Could not send ZPL to the printer.')}
        />
        <button type="button" disabled={!selectedRows.length || busy} onClick={printPdf} className="h-10 px-3 rounded-lg border text-sm font-semibold disabled:opacity-50">
          PDF fallback
        </button>
        <button
          type="button"
          disabled={!labels.length}
          onClick={() => {
            downloadText('barcode-labels.zpl', buildZpl(labels));
            setNotice('Downloaded raw ZPL.');
          }}
          className="h-10 px-3 rounded-lg border text-sm font-semibold disabled:opacity-50"
        >
          Download ZPL
        </button>
      </div>
      <div className="print:hidden bg-surface-container-lowest rounded-xl border border-outline-variant/30 overflow-hidden">
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-on-surface-variant">No unprinted generated barcodes on this terminal.</p>
        ) : (
          <table className="w-full text-left">
            <thead className="text-[11px] uppercase text-on-surface-variant bg-surface-container-low">
              <tr>
                <th className="p-3 w-10" />
                <th className="p-3">Product</th>
                <th className="p-3">SKU</th>
                <th className="p-3">Price (ERN)</th>
                <th className="p-3">Barcode</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-outline-variant/15">
                  <td className="p-3"><input type="checkbox" checked={selected.has(row.id)} onChange={() => toggle(row.id)} /></td>
                  <td className="p-3">{row.productName} · {row.size}/{row.color}</td>
                  <td className="p-3 font-mono text-sm">{row.sku}</td>
                  <td className="p-3 font-mono text-sm">{formatMoney(row.price)}</td>
                  <td className="p-3 font-mono text-sm">{row.barcode}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <section className="hidden print:grid grid-cols-2 gap-6">
        {(selectedRows.length ? selectedRows : rows).map((row) => (
          <article key={row.id} className="border border-black p-4">
            <p className="text-sm font-semibold">{row.productName}</p>
            <p className="text-xs font-mono">{row.sku} · {row.size} / {row.color} · {formatMoney(row.price)}</p>
            <div className="mt-2 flex justify-center"><BarcodeMark value={row.barcode} /></div>
          </article>
        ))}
      </section>
      {confirmOpen && (
        <div className="print:hidden fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-xl p-6 max-w-md space-y-3">
            <h2 className="font-semibold">Did the labels print?</h2>
            <p className="text-sm text-on-surface-variant">If you cancelled the print dialog, keep them in the queue.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => confirmPrinted(false)} className="h-10 px-4 rounded-lg border text-sm font-semibold">No, keep in queue</button>
              <button type="button" onClick={() => confirmPrinted(true)} className="h-10 px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold">Yes, mark printed</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
