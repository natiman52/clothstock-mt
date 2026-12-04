import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import apiClient from '../../api/client';
import { formatApiError } from '../../utils/apiError';
import { emptyVariantRow, optionKey } from './VariantRowsEditor';
import useBarcodeScan from '../../hooks/useBarcodeScan';

export function rowFromSuggestion(suggestion) {
  return {
    ...emptyVariantRow(),
    size: String(suggestion.size || '').trim(),
    color: String(suggestion.color || '').trim(),
    barcode: suggestion.barcode,
    price: suggestion.price != null ? String(suggestion.price) : '',
    initial_quantity: 1,
  };
}

function focusedBarcodeField() {
  const target = document.activeElement;
  if (!target?.dataset?.barcodeField) return null;
  return target.dataset.rowKey || null;
}

function filled(row) {
  return Boolean(
    String(row.size || '').trim()
    || String(row.color || '').trim()
    || String(row.barcode || '').trim()
    || String(row.sku || '').trim(),
  );
}

export default function ScanToAdd({
  rows,
  onChange,
  existingKeys = [],
  fillFocusedBarcode = false,
}) {
  const [manual, setManual] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [searching, setSearching] = useState(false);
  const inputRef = useRef(null);
  const rowsRef = useRef(rows);
  const searchingRef = useRef(false);
  rowsRef.current = rows;

  const handleCode = useCallback(async (code) => {
    const scanned = String(code || '').replace(/[^0-9A-Za-z]/g, '');
    if (!scanned || searchingRef.current) return;

    if (fillFocusedBarcode) {
      const rowKey = focusedBarcodeField();
      if (rowKey) {
        onChange(rowsRef.current.map((row) => (row.key === rowKey ? { ...row, barcode: scanned } : row)));
        setError('');
        setNotice('Barcode filled on the selected row.');
        setManual('');
        return;
      }
    }

    searchingRef.current = true;
    setError('');
    setNotice('');
    flushSync(() => {
      setSearching(true);
    });
    try {
      const currentRows = rowsRef.current;
      if (currentRows.some((row) => String(row.barcode || '').trim() === scanned)) {
        setNotice('That barcode is already in this list.');
        return;
      }

      const result = await apiClient.get(`/api/barcode/lookup/?code=${encodeURIComponent(scanned)}`);
      if (result.existing) {
        setError(result.message);
        return;
      }
      const suggestion = result.suggestion;
      if (!suggestion) {
        setError('Could not use that barcode.');
        return;
      }
      const nextRow = rowFromSuggestion(suggestion);
      const key = optionKey(nextRow.size, nextRow.color);
      const latest = rowsRef.current;
      if (
        nextRow.size && nextRow.color && (
          existingKeys.includes(key)
          || latest.some((row) => optionKey(row.size, row.color) === key && row.size && row.color)
        )
      ) {
        setError(`A variant with size ${nextRow.size} and color ${nextRow.color} is already in this list.`);
        return;
      }
      const blankOnly = latest.length === 1 && !filled(latest[0]);
      onChange(blankOnly ? [nextRow] : [...latest.filter(filled), nextRow]);
      setNotice(result.message);
      setManual('');
    } catch (err) {
      setError(formatApiError(err, 'Lookup failed. Barcode was not added.'));
    } finally {
      searchingRef.current = false;
      setSearching(false);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [existingKeys, fillFocusedBarcode, onChange]);

  useBarcodeScan({
    enabled: !searching,
    onScan: handleCode,
  });

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <div className="rounded-lg border border-outline-variant/30 bg-surface-container-low/50 p-3 space-y-2">
      {searching && (
        <div className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4" role="alert" aria-live="assertive">
          <div className="bg-surface-container-lowest rounded-xl shadow-xl px-8 py-6 flex flex-col items-center gap-3 min-w-[220px]">
            <span className="material-symbols-outlined text-[36px] text-primary animate-spin">progress_activity</span>
            <p className="font-headline-sm text-on-surface font-semibold">Searching</p>
            <p className="text-sm text-on-surface-variant text-center">Looking up this barcode…</p>
          </div>
        </div>
      )}
      <div>
        <p className="font-semibold text-sm text-on-surface">Scan to add a SKU</p>
        <p className="text-[11px] text-on-surface-variant">
          Click this box, then scan. Lookup only adds a variant row. Product name, category, and description stay as you typed them.
        </p>
      </div>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          data-scan-catcher="1"
          value={manual}
          onChange={(event) => setManual(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              handleCode(manual);
            }
          }}
          placeholder="Click here, then scan or paste a barcode"
          autoComplete="off"
          className="flex-1 h-10 px-3 rounded-lg bg-surface-container-lowest font-mono text-sm"
        />
        <button
          type="button"
          disabled={searching}
          onClick={() => handleCode(manual)}
          className="h-10 px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold disabled:opacity-60 cursor-pointer"
        >
          Add
        </button>
      </div>
      {notice && <p className="text-xs text-[#047857]">{notice}</p>}
      {error && <p className="text-xs text-error">{error}</p>}
    </div>
  );
}
