import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import VariantIdentity from '../catalog/VariantIdentity';

const REASONS = [
  ['STOCK_ADJUSTMENT', 'inventory.reasonStock'],
  ['RETURN', 'inventory.reasonReturn'],
  ['STOCKTAKE_RECONCILIATION', 'inventory.reasonStocktake'],
  ['WAREHOUSE_TRANSFER', 'inventory.reasonTransfer'],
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
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState('add');
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState('STOCK_ADJUSTMENT');
  const [notes, setNotes] = useState('');
  const [pickedId, setPickedId] = useState(selectedItem?.variantId || '');
  const [feedback, setFeedback] = useState(null);

  const storeOptions = [
    { id: 'storage', name: t('nav.centralStorage') },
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
      setFeedback({ type: 'error', text: t('inventory.selectVariant') });
      return;
    }
    if (invalidQuantity) {
      setFeedback({ type: 'error', text: t('inventory.invalidQty') });
      return;
    }
    if (wouldGoNegative) {
      setFeedback({ type: 'error', text: t('inventory.onlyAvailable', { count: currentStock }) });
      return;
    }
    if (!reason) {
      setFeedback({ type: 'error', text: t('inventory.reasonRequired') });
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
        text: response?.message || t('inventory.recorded'),
      });
      setNotes('');
    } catch (submitError) {
      setFeedback({
        type: 'error',
        text: submitError.message || t('inventory.updateFailed'),
      });
    }
  }

  return (
    <section className="overflow-hidden rounded-xl border border-outline-variant/30 bg-surface-container-lowest shadow-sm">
      <div className="border-b border-outline-variant/20 p-space-md sm:p-space-lg">
        <h2 className="font-headline-md text-on-surface">{t('inventory.movementTitle')}</h2>
        <p className="mt-1 text-sm text-on-surface-variant">
          {t('inventory.movementHelp')}
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm font-semibold text-on-surface">
            {t('inventory.locationLabel')}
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
            {t('inventory.findVariant')}
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('inventory.variantSearch')}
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
          {t('inventory.loadVariantsFailed', { detail: error })}
        </p>
      )}

      <div className="grid grid-cols-1 gap-0 lg:grid-cols-5">
        <div className="max-h-96 overflow-y-auto border-b border-outline-variant/20 lg:col-span-3 lg:border-b-0 lg:border-r">
          {isLoading ? (
            <p className="p-space-lg text-sm text-on-surface-variant" role="status">{t('inventory.loadingVariants')}</p>
          ) : visibleVariants.length === 0 ? (
            <p className="p-space-lg text-sm text-on-surface-variant">{t('inventory.noActiveVariants')}</p>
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
                        sku={variant.sku || t('inventory.noSku')}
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
              {t('inventory.chooseVariant')}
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
                  {t('inventory.currentStock')} <strong>{currentStock}</strong>
                </p>
              </div>
              <fieldset>
                <legend className="mb-1 text-sm font-semibold text-on-surface">{t('inventory.action')}</legend>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    ['set', t('inventory.setQty'), 'edit'],
                    ['add', t('common.add'), 'add'],
                    ['subtract', t('inventory.subtract'), 'remove'],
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
                {t('inventory.units')}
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
                {t('inventory.newBalance', { count: Number.isFinite(projected) ? projected : currentStock })}
              </p>
              <label className="flex flex-col gap-1 text-sm font-semibold text-on-surface">
                {t('inventory.reason')} <span className="text-error">*</span>
                <select
                  required
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  className="h-10 rounded-lg border border-outline-variant/50 bg-white px-3"
                >
                  {REASONS.map(([value, labelKey]) => <option key={value} value={value}>{t(labelKey)}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold text-on-surface">
                {t('inventory.notesLabel')} <span className="font-normal text-on-surface-variant">{t('common.optional')}</span>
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
                  ? t('inventory.saving')
                  : t('inventory.record')}
              </button>
            </>
          )}
        </form>
      </div>
    </section>
  );
}
