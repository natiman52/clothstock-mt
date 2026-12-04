import { useMemo, useState } from 'react';
import VariantIdentity from '../catalog/VariantIdentity';

const STORAGE = { id: 'storage', name: 'Central storage' };

const REASONS = [
  ['STOCK_ADJUSTMENT', 'Stock adjustment / restock'],
  ['RETURN', 'Customer return'],
  ['STOCKTAKE_RECONCILIATION', 'Stocktake reconciliation'],
  ['WAREHOUSE_TRANSFER', 'Warehouse transfer'],
];

export default function StockManagementPanel({
  stores,
  variants,
  inventory,
  storeId,
  onStoreChange,
  selectedItem,
  isLoading,
  error,
  busy,
  busyVariantId,
  onSubmit,
}) {
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState('add');
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState('STOCK_ADJUSTMENT');
  const [notes, setNotes] = useState('');
  const [pickedId, setPickedId] = useState(selectedItem?.variantId || '');
  const [feedback, setFeedback] = useState(null);

  const storeOptions = [
    STORAGE,
    ...stores.map((store) => ({ ...store, id: String(store.id) })),
  ];
  const quantityByVariant = useMemo(() => new Map(
    inventory.map((record) => [
      String(record.variant?.id ?? record.variant ?? record.variantId),
      Number(record.quantity_on_hand ?? record.quantity ?? 0),
    ]),
  ), [inventory]);

  const visibleVariants = useMemo(() => {
    const query = search.trim().toLowerCase();
    return variants
      .filter((variant) => variant.is_active !== false)
      .filter((variant) => variant.product?.is_active !== false)
      .filter((variant) => {
        const searchable = [
          variant.sku,
          variant.barcode,
          variant.product_name,
          variant.product?.name,
          variant.size,
          variant.color,
        ].filter(Boolean).join(' ').toLowerCase();
        return !query || searchable.includes(query);
      })
      .sort((a, b) => (
        (a.product_name || a.product?.name || '').localeCompare(
          b.product_name || b.product?.name || '',
        ) || String(a.sku || '').localeCompare(String(b.sku || ''))
      ));
  }, [variants, search]);

  const activeVariant = visibleVariants.find((variant) => String(variant.id) === String(pickedId || selectedItem?.variantId))
    || selectedItem;
  const currentStock = activeVariant
    ? (quantityByVariant.get(String(activeVariant.id || activeVariant.variantId)) ?? selectedItem?.quantity ?? 0)
    : 0;
  const qtyNumber = Number(quantity);
  const invalidQuantity = !Number.isInteger(qtyNumber) || qtyNumber < 0 || (mode !== 'set' && qtyNumber < 1);
  const projected = mode === 'add'
    ? currentStock + qtyNumber
    : mode === 'subtract'
      ? currentStock - qtyNumber
      : qtyNumber;
  const wouldGoNegative = mode === 'subtract' && projected < 0;

  async function submit(event) {
    event.preventDefault();
    setFeedback(null);
    const variantId = activeVariant?.id || activeVariant?.variantId;
    if (!variantId) {
      setFeedback({ type: 'error', text: 'Select a variant to update stock.' });
      return;
    }
    if (invalidQuantity) {
      setFeedback({ type: 'error', text: 'Enter a valid whole-number quantity.' });
      return;
    }
    if (wouldGoNegative) {
      setFeedback({ type: 'error', text: `Only ${currentStock} units are available at this location.` });
      return;
    }
    if (!reason) {
      setFeedback({ type: 'error', text: 'An adjustment reason is required for the sync ledger.' });
      return;
    }
    try {
      const response = await onSubmit({
        variantId,
        store: storeId,
        type: mode,
        quantity: qtyNumber,
        reason,
        notes,
      });
      setFeedback({
        type: 'success',
        text: response?.message || 'Stock movement recorded and queued for POS sync.',
      });
      setNotes('');
    } catch (submitError) {
      setFeedback({
        type: 'error',
        text: submitError.message || 'Stock could not be updated.',
      });
    }
  }

  return (
    <section className="overflow-hidden rounded-xl border border-outline-variant/30 bg-surface-container-lowest shadow-sm">
      <div className="border-b border-outline-variant/20 p-space-md sm:p-space-lg">
        <h2 className="font-headline-md text-on-surface">Stock movement</h2>
        <p className="mt-1 text-sm text-on-surface-variant">
          Set opening quantity, add units, or subtract units for a variant at one location. Every change writes an immutable ledger row and a server sync event for offline POS terminals.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm font-semibold text-on-surface">
            Location
            <select
              value={storeId}
              onChange={(event) => {
                onStoreChange(event.target.value);
                setFeedback(null);
              }}
              className="h-10 rounded-lg border border-outline-variant/50 bg-white px-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
            >
              {storeOptions.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-on-surface">
            Find a variant
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search SKU, product, barcode..."
              className="h-10 rounded-lg border border-outline-variant/50 bg-white px-3 font-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
            />
          </label>
        </div>
      </div>

      {feedback && (
        <p
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mx-space-md mt-space-md rounded-lg p-3 text-sm ${
            feedback.type === 'error'
              ? 'bg-error-container text-on-error-container'
              : 'bg-[#ecfdf5] text-[#047857]'
          }`}
        >
          {feedback.text}
        </p>
      )}
      {error && (
        <p role="alert" className="mx-space-md mt-space-md rounded-lg bg-error-container p-3 text-sm text-on-error-container">
          Could not load variants or current stock: {error}
        </p>
      )}

      <div className="grid grid-cols-1 gap-0 lg:grid-cols-5">
        <div className="max-h-96 overflow-y-auto border-b border-outline-variant/20 lg:col-span-3 lg:border-b-0 lg:border-r">
          {isLoading ? (
            <p className="p-space-lg text-sm text-on-surface-variant" role="status">Loading variants…</p>
          ) : visibleVariants.length === 0 ? (
            <p className="p-space-lg text-sm text-on-surface-variant">No active variants match this search.</p>
          ) : (
            <ul className="divide-y divide-outline-variant/20">
              {visibleVariants.map((variant) => {
                const selected = String(variant.id) === String(pickedId || selectedItem?.variantId);
                const stock = quantityByVariant.get(String(variant.id)) ?? 0;
                return (
                  <li key={variant.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setPickedId(String(variant.id));
                        setFeedback(null);
                      }}
                      className={`flex w-full items-center justify-between gap-3 p-space-md text-left ${
                        selected ? 'bg-surface-container-low' : 'hover:bg-surface-container-low/50'
                      }`}
                    >
                      <VariantIdentity
                        name={variant.product_name || variant.product?.name || selectedItem?.name}
                        sku={variant.sku || 'No SKU'}
                        detail={[variant.size, variant.color].filter(Boolean).join(' / ')}
                        compact
                      />
                      <span className="shrink-0 font-mono text-sm font-bold text-on-surface">{stock}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <form onSubmit={submit} className="space-y-3 p-space-md sm:p-space-lg lg:col-span-2">
          {!activeVariant ? (
            <p className="rounded-lg bg-surface-container-low p-3 text-sm text-on-surface-variant">
              Choose a variant, then set, add, or subtract stock with a required reason.
            </p>
          ) : (
            <>
              <div className="rounded-lg bg-surface-container-low p-3">
                <VariantIdentity
                  name={activeVariant.product_name || activeVariant.product?.name || selectedItem?.name}
                  sku={activeVariant.sku || selectedItem?.sku}
                  detail={[activeVariant.size || selectedItem?.size, activeVariant.color || selectedItem?.color].filter(Boolean).join(' / ')}
                  compact
                />
                <p className="mt-1 text-sm text-on-surface-variant">
                  Current stock: <strong>{currentStock}</strong>
                </p>
              </div>
              <fieldset>
                <legend className="mb-1 text-sm font-semibold text-on-surface">Action</legend>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    ['set', 'Set qty', 'edit'],
                    ['add', 'Add', 'add'],
                    ['subtract', 'Subtract', 'remove'],
                  ].map(([value, label, icon]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={mode === value}
                      onClick={() => setMode(value)}
                      className={`flex h-10 items-center justify-center gap-1 rounded-lg border text-xs font-semibold ${
                        mode === value
                          ? 'border-primary bg-primary text-on-primary'
                          : 'border-outline-variant/50 text-on-surface hover:bg-surface-container'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">{icon}</span>
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="flex flex-col gap-1 text-sm font-semibold text-on-surface">
                Units
                <input
                  type="number"
                  min={mode === 'set' ? '0' : '1'}
                  step="1"
                  required
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value === '' ? '' : Number(event.target.value))}
                  className="h-10 rounded-lg border border-outline-variant/50 px-3 font-mono focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
                />
              </label>
              <p className={`text-sm font-semibold ${wouldGoNegative ? 'text-error' : 'text-on-surface-variant'}`}>
                New balance: {Number.isFinite(projected) ? projected : currentStock}
              </p>
              <label className="flex flex-col gap-1 text-sm font-semibold text-on-surface">
                Reason <span className="text-error">*</span>
                <select
                  required
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  className="h-10 rounded-lg border border-outline-variant/50 bg-white px-3"
                >
                  {REASONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold text-on-surface">
                Notes <span className="font-normal text-on-surface-variant">(optional)</span>
                <input
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={500}
                  className="h-10 rounded-lg border border-outline-variant/50 px-3 font-normal"
                />
              </label>
              <button
                type="submit"
                disabled={busy || invalidQuantity || Boolean(wouldGoNegative)}
                className="h-10 w-full rounded-lg bg-primary px-4 font-semibold text-on-primary disabled:opacity-50"
              >
                {busy && String(busyVariantId) === String(activeVariant.id || activeVariant.variantId)
                  ? 'Saving…'
                  : 'Record stock movement'}
              </button>
            </>
          )}
        </form>
      </div>
    </section>
  );
}
