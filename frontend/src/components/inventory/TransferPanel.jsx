import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import VariantIdentity from '../catalog/VariantIdentity';

export default function TransferPanel({
  stores,
  sourceInventory,
  variants,
  sourceStore,
  onSourceStoreChange,
  isLoading,
  sourceError,
  busy,
  onSubmit,
}) {
  const { t } = useTranslation();
  const [toStore, setToStore] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [lines, setLines] = useState([]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);

  const storeOptions = [{ id: 'storage', name: t('nav.centralStorage') }, ...stores.map((store) => ({ ...store, id: String(store.id) }))];
  const sourceLabel = storeOptions.find((store) => store.id === sourceStore)?.name || t('inventory.source');
  const targetLabel = storeOptions.find((store) => store.id === toStore)?.name || t('inventory.destination');
  const availableItems = useMemo(() => sourceInventory.map((record) => {
      const variantId = String(record.variant?.id || record.variantId);
      const variant = variants.find((item) => String(item.id) === variantId);
      return {
        id: variantId,
        sku: record.sku || variant?.sku || variantId,
        name: record.name || variant?.product_name || t('common.product'),
        size: record.size || variant?.size || '',
        color: record.color || variant?.color || '',
        barcode: record.barcode || variant?.barcode || '',
        available: Number(record.quantity),
      };
    }).sort((a, b) => a.sku.localeCompare(b.sku)),[sourceInventory, sourceStore, variants, t]);

  const filteredItems = useMemo(() => {
    const query = itemSearch.trim().toLowerCase();
    if (!query) return availableItems;
    return availableItems.filter((item) => [
      item.sku,
      item.name,
      item.size,
      item.color,
      item.barcode,
    ].join(' ').toLowerCase().includes(query));
  }, [availableItems, itemSearch]);

  function changeSource(value) {
    onSourceStoreChange(value);
    setLines([]);
    setConfirming(false);
    setError('');
  }

  function addItem(item) {
    if (!item) return;
    setLines((current) => {
      const existing = current.find((line) => line.variantId === item.id);
      if (existing) {
        return current.map((line) => line.variantId === item.id
          ? { ...line, quantity: Math.min(item.available, line.quantity + 1) }
          : line);
      }
      return [...current, { ...item, variantId: item.id, quantity: 1 }];
    });
    setError('');
  }

  function updateQuantity(variantId, quantity) {
    setLines((current) => current.map((line) => (
      line.variantId === variantId ? { ...line, quantity } : line
    )));
    setError('');
  }

  function validate() {
    if (!sourceStore || !toStore) return t('inventory.chooseBoth');
    if (sourceStore === toStore) return t('inventory.mustDiffer');
    if (!lines.length) return t('inventory.addItem');
    const invalid = lines.find((line) =>
      !Number.isInteger(Number(line.quantity)) ||
      Number(line.quantity) < 1 ||
      Number(line.quantity) > line.available);
    if (invalid) {
      return t('inventory.qtyRange', { sku: invalid.sku, max: invalid.available });
    }
    return '';
  }

  async function submitTransfer() {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      setConfirming(false);
      return;
    }
    setError('');
    try {
      await onSubmit({ fromStore: sourceStore, toStore, lines, notes });
      setLines([]);
      setNotes('');
      setConfirming(false);
    } catch (submitError) {
      if (submitError.completedVariantIds?.length) {
        const completedIds = new Set(submitError.completedVariantIds);
        setLines((current) => current.filter((line) => !completedIds.has(line.variantId)));
      }
      setError(submitError.message || t('inventory.transferFailed'));
      setConfirming(false);
    }
  }

  const optionDetail = (item) => t('inventory.availableDetail', { detail: `${item.size || '—'} / ${item.color || '—'}`, count: item.available });

  return (
    <section className="rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-space-md shadow-sm sm:p-space-lg">
      <div className="mb-4">
        <h2 className="font-headline-md text-on-surface">{t('inventory.transferTitle')}</h2>
        <p className="mt-1 text-sm text-on-surface-variant">
          {t('inventory.transferHelp')}
        </p>
      </div>
      {error && <p role="alert" className="mb-3 rounded-lg bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {sourceError && (
        <p role="alert" className="mb-3 rounded-lg bg-error-container p-3 text-sm text-on-error-container">
          {t('inventory.sourceLoadFailed', { detail: sourceError })}
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-semibold text-on-surface">
          {t('inventory.from')}
          <select value={sourceStore} onChange={(event) => changeSource(event.target.value)} className="h-10 rounded-lg border border-outline-variant/50 bg-white px-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary">
            {storeOptions.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-on-surface">
          {t('inventory.to')}
          <select value={toStore} onChange={(event) => setToStore(event.target.value)} className="h-10 rounded-lg border border-outline-variant/50 bg-white px-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary">
            <option value="">{t('inventory.selectDestination')}</option>
            {storeOptions.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
          </select>
        </label>
      </div>

      <div className="mt-4">
        <label className="flex flex-col gap-1 text-sm font-semibold text-on-surface" htmlFor="transfer-item-search">
          {t('inventory.findVariant')}
          <input
            id="transfer-item-search"
            type="search"
            value={itemSearch}
            onChange={(event) => setItemSearch(event.target.value)}
            placeholder={t('inventory.transferSearch')}
            disabled={isLoading || !availableItems.length}
            className="h-10 rounded-lg border border-outline-variant/50 bg-white px-3 font-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
          />
        </label>
        <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-outline-variant/30">
          {isLoading ? (
            <p className="p-3 text-sm text-on-surface-variant">{t('inventory.loadingSource')}</p>
          ) : !availableItems.length ? (
            <p className="p-3 text-sm text-on-surface-variant">{t('inventory.noStock')}</p>
          ) : !filteredItems.length ? (
            <p className="p-3 text-sm text-on-surface-variant">{t('inventory.noVariants')}</p>
          ) : (
            <ul className="divide-y divide-outline-variant/20">
              {filteredItems.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => addItem(item)}
                    className="flex w-full items-center justify-between gap-3 p-3 text-left hover:bg-surface-container-low"
                  >
                    <VariantIdentity name={item.name} sku={item.sku} detail={optionDetail(item)} compact />
                    <span className="shrink-0 text-xs font-semibold text-primary">{t('common.add')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-3 overflow-x-auto rounded-lg border border-outline-variant/30">
        <table className="w-full min-w-[500px] text-left text-sm">
          <thead className="bg-surface-container-low text-on-surface-variant">
            <tr><th className="px-3 py-2">{t('inventory.item')}</th><th className="px-3 py-2 text-right">{t('inventory.available')}</th><th className="px-3 py-2">{t('inventory.transferQty')}</th><th className="px-3 py-2"><span className="sr-only">{t('common.remove')}</span></th></tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/20">
            {lines.map((line) => (
              <tr key={line.variantId}>
                <td className="px-3 py-2">
                  <VariantIdentity name={line.name} sku={line.sku} detail={`${line.size || '—'} / ${line.color || '—'}`} compact />
                </td>
                <td className="px-3 py-2 text-right font-mono">{line.available}</td>
                <td className="px-3 py-2">
                  <input
                    type="number"
                    min="1"
                    max={line.available}
                    step="1"
                    required
                    value={line.quantity}
                    onChange={(event) => updateQuantity(line.variantId, event.target.value === '' ? '' : Number(event.target.value))}
                    aria-label={t('inventory.qtyFor', { sku: line.sku })}
                    className="h-9 w-24 rounded-md border border-outline-variant/50 px-2 font-mono focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
                  />
                </td>
                <td className="px-3 py-2 text-right">
                  <button type="button" onClick={() => setLines((current) => current.filter((entry) => entry.variantId !== line.variantId))} className="rounded px-2 py-1 text-error hover:bg-error-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary" aria-label={t('inventory.removeSku', { sku: line.sku })}>{t('common.remove')}</button>
                </td>
              </tr>
            ))}
            {!lines.length && <tr><td colSpan={4} className="px-3 py-6 text-center text-on-surface-variant">{t('inventory.noItems')}</td></tr>}
          </tbody>
        </table>
      </div>

      <label className="mt-3 flex flex-col gap-1 text-sm font-semibold text-on-surface">
        {t('inventory.notes')} <span className="font-normal text-on-surface-variant">{t('common.optional')}</span>
        <input value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={500} placeholder={t('inventory.notesPlaceholder')} className="h-10 rounded-lg border border-outline-variant/50 px-3 font-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary" />
      </label>

      <button
        type="button"
        disabled={busy || !lines.length}
        onClick={() => {
          const validationError = validate();
          if (validationError) setError(validationError);
          else {
            setError('');
            setConfirming(true);
          }
        }}
        className="mt-4 h-10 rounded-lg bg-primary px-4 font-semibold text-on-primary hover:bg-primary-container disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
      >
        {t('inventory.review')}
      </button>

      {confirming && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="transfer-confirm-title" className="w-full max-w-lg rounded-xl bg-surface-container-lowest p-space-lg shadow-xl">
            <h3 id="transfer-confirm-title" className="font-headline-md">{t('inventory.confirmTitle')}</h3>
            <p className="mt-2 text-sm text-on-surface-variant">{sourceLabel} → {targetLabel}</p>
            <ul className="mt-3 max-h-48 space-y-2 overflow-auto text-sm">
              {lines.map((line) => (
                <li key={line.variantId} className="flex justify-between gap-3">
                  <VariantIdentity name={line.name} sku={line.sku} compact />
                  <span className="font-mono font-bold shrink-0">{line.quantity} / {line.available}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-on-surface-variant">{t('inventory.confirmHelp')}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="h-10 rounded-lg border border-outline-variant/50 px-4 font-semibold text-on-surface disabled:opacity-50">{t('common.back')}</button>
              <button type="button" onClick={submitTransfer} disabled={busy} className="h-10 rounded-lg bg-primary px-4 font-semibold text-on-primary disabled:opacity-50">{busy ? t('inventory.transferring') : t('inventory.confirm')}</button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
