import { useState } from 'react';
import PrintLabelService, { PrintLabelError } from '../../services/printLabel';

export default function PrintLabel({
  items = [],
  disabled = false,
  children,
  className = 'h-10 px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold disabled:opacity-50 cursor-pointer',
  onSuccess,
  onError,
  onBusyChange,
}) {
  const [busy, setBusy] = useState(false);
  const count = items.length;

  async function handlePrint() {
    if (!count || disabled || busy) return;
    setBusy(true);
    onBusyChange?.(true);
    try {
      const result = await PrintLabelService.print(items);
      onSuccess?.(result);
    } catch (err) {
      const error = err instanceof PrintLabelError
        ? err
        : new PrintLabelError(err?.message || 'Could not send ZPL to the printer.', { printer: err?.data || null });
      onError?.(error);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handlePrint}
      disabled={!count || disabled || busy}
      className={className}
    >
      {children || (busy ? 'Sending ZPL…' : `Print selected (${count})`)}
    </button>
  );
}
