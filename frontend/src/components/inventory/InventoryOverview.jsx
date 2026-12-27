import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import VariantIdentity from '../catalog/VariantIdentity';

function stockState(quantity, t) {
  if (quantity < 0) return { label: t('inventory.negative'), style: 'bg-error-container text-on-error-container' };
  if (quantity === 0) return { label: t('inventory.outOfStock'), style: 'bg-error-container text-on-error-container' };
  if (quantity <= 5) return { label: t('inventory.lowStock'), style: 'bg-amber-100 text-amber-900' };
  return { label: t('inventory.inStock'), style: 'bg-[#ecfdf5] text-[#047857]' };
}

export default function InventoryOverview({
  rows,
  attentionRows = [],
  summary = {},
  stores,
  categories,
  storeId,
  categoryId,
  search,
  sortBy,
  statusFilter,
  pagination,
  isLoading,
  error,
  onStoreChange,
  onCategoryChange,
  onSearchChange,
  onSortChange,
  onStatusChange,
  onPageChange,
  onRefresh,
  onAdjust,
  selectedRowId,
}) {
  const { t } = useTranslation();
  const [attentionOpen, setAttentionOpen] = useState(false);
  const totalUnits = summary.totalUnits ?? rows.reduce((total, row) => total + row.quantity, 0);
  const skuCount = summary.skuCount ?? rows.length;
  const lowStock = summary.attentionLow ?? rows.filter((row) => row.quantity > 0 && row.quantity <= 5).length;
  const outOfStock = summary.attentionOut ?? rows.filter((row) => row.quantity <= 0).length;

  return (
    <section className="overflow-hidden rounded-xl border border-outline-variant/30 bg-surface-container-lowest shadow-sm">
      <div className="flex flex-col justify-between gap-3 border-b border-outline-variant/20 p-space-md sm:flex-row sm:items-center sm:p-space-lg">
        <div>
          <h2 className="font-headline-md text-on-surface">{t('inventory.overview')}</h2>
          <p className="mt-1 font-body-sm text-on-surface-variant">
            {t('inventory.overviewHelp')}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-outline-variant/50 px-3 font-body-sm font-semibold text-on-surface hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">refresh</span>
          {t('common.refresh')}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 border-b border-outline-variant/20 bg-surface-container-low/40 p-space-md sm:grid-cols-3">
        <Summary label={t('inventory.activeSkus')} value={skuCount} />
        <Summary label={t('inventory.unitsInStock')} value={totalUnits} />
        <Summary label={t('inventory.needsAttention')} value={t('inventory.attentionSummary', { low: lowStock, out: outOfStock })} />
      </div>

      {attentionRows.length > 0 && (
        <div className="border-b border-outline-variant/20 p-space-md">
          <button
            type="button"
            onClick={() => setAttentionOpen((open) => !open)}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="font-semibold text-on-surface">{t('inventory.needsAttention')}</span>
            <span className="text-sm text-on-surface-variant">
              {attentionOpen ? t('inventory.hide') : t('inventory.viewAll')} · {t('inventory.attentionCount', { count: attentionRows.length, more: summary.attentionHasMore ? '+' : '' })}
            </span>
          </button>
          {attentionOpen && (
            <ul className="mt-3 max-h-72 space-y-1 overflow-y-auto">
              {attentionRows.map((row) => {
                const status = stockState(row.quantity, t);
                return (
                  <li key={`attn-${row.id}`} className="flex items-center justify-between gap-2 rounded-lg bg-surface-container-lowest px-3 py-2">
                    <div className="min-w-0">
                      <VariantIdentity name={row.name} sku={row.sku} detail={row.storeName} compact />
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${status.style}`}>{status.label}</span>
                      <span className="font-mono text-sm font-bold">{row.quantity}</span>
                      <button type="button" onClick={() => onAdjust(row)} className="rounded-lg border border-outline-variant/50 px-2 py-1 text-xs font-semibold">{t('common.adjust')}</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 border-b border-outline-variant/20 p-space-md md:grid-cols-4">
        <label className="flex flex-col gap-1 font-label-sm font-semibold text-on-surface">
          {t('inventory.search')}
          <input
            type="search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={t('inventory.searchPlaceholder')}
            className="h-10 rounded-lg border border-outline-variant/50 bg-surface-container-lowest px-3 font-body-sm font-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
          />
        </label>
        <label className="flex flex-col gap-1 font-label-sm font-semibold text-on-surface">
          {t('inventory.store')}
          <select
            value={storeId}
            onChange={(event) => onStoreChange(event.target.value)}
            className="h-10 rounded-lg border border-outline-variant/50 bg-surface-container-lowest px-3 font-body-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
          >
            <option value="all">{t('nav.allLocations')}</option>
            <option value="storage">{t('nav.centralStorage')}</option>
            {stores.map((store) => (
              <option key={store.id} value={String(store.id)}>
                {store.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 font-label-sm font-semibold text-on-surface">
          {t('inventory.category')}
          <select
            value={categoryId}
            onChange={(event) => onCategoryChange(event.target.value)}
            className="h-10 rounded-lg border border-outline-variant/50 bg-surface-container-lowest px-3 font-body-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
          >
            <option value="all">{t('inventory.allCategories')}</option>
            {categories.map((category) => (
              <option key={category.id} value={String(category.id)}>{category.name}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 font-label-sm font-semibold text-on-surface">
          {t('inventory.sortBy')}
          <select
            value={sortBy}
            onChange={(event) => onSortChange(event.target.value)}
            className="h-10 rounded-lg border border-outline-variant/50 bg-surface-container-lowest px-3 font-body-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
          >
            <option value="name">{t('inventory.sortName')}</option>
            <option value="quantity-desc">{t('inventory.sortQtyDesc')}</option>
            <option value="quantity-asc">{t('inventory.sortQtyAsc')}</option>
            <option value="status">{t('inventory.sortStatus')}</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-outline-variant/20 px-space-md pb-space-md">
        <label htmlFor="inventory-status" className="font-label-sm font-semibold text-on-surface">{t('inventory.stockStatus')}</label>
        <select
          id="inventory-status"
          value={statusFilter}
          onChange={(event) => onStatusChange(event.target.value)}
          className="h-9 rounded-lg border border-outline-variant/50 bg-surface-container-lowest px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
        >
          <option value="all">{t('inventory.allStock')}</option>
          <option value="in-stock">{t('inventory.inStock')}</option>
          <option value="low-stock">{t('inventory.lowStockRange')}</option>
          <option value="out-of-stock">{t('inventory.outOfStock')}</option>
        </select>
      </div>

      {error && (
        <div role="alert" className="m-space-md rounded-lg bg-error-container p-3 font-body-sm text-on-error-container">
          {t('inventory.loadFailed', { detail: error })}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left">
          <thead className="bg-surface-container-low font-label-sm uppercase tracking-wide text-on-surface-variant">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">{t('inventory.item')}</th>
              <th scope="col" className="px-4 py-3 font-semibold">{t('inventory.category')}</th>
              <th scope="col" className="px-4 py-3 font-semibold">{t('inventory.location')}</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">{t('inventory.onHand')}</th>
              <th scope="col" className="px-4 py-3 font-semibold">{t('inventory.status')}</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">{t('inventory.action')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/20">
            {isLoading && (
              <tr><td colSpan={6} className="px-4 py-12 text-center text-on-surface-variant" role="status">{t('inventory.loading')}</td></tr>
            )}
            {!isLoading && !error && rows.map((row) => {
              const status = stockState(row.quantity, t);
              return (
                <tr key={row.id} className={`hover:bg-surface-container-low/50 ${row.variantId === selectedRowId ? 'bg-primary/5' : ''}`}>
                  <td className="px-4 py-3">
                    <VariantIdentity name={row.name} sku={row.sku} detail={`${row.size || '—'} / ${row.color || '—'}`} compact />
                  </td>
                  <td className="px-4 py-3 text-sm text-on-surface-variant">{row.categoryName || t('common.uncategorized')}</td>
                  <td className="px-4 py-3 text-sm text-on-surface-variant">{row.storeName}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-on-surface">{row.quantity}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${status.style}`}>
                      {status.label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onAdjust(row)}
                      className="rounded-lg border border-outline-variant/50 px-3 py-1.5 text-sm font-semibold text-on-surface hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
                      aria-label={t('inventory.adjustFor', { sku: row.sku })}
                    >
                      {t('common.adjust')}
                    </button>
                  </td>
                </tr>
              );
            })}
            {!isLoading && !error && !rows.length && (
              <tr>
                <td colSpan={6} className="px-4 py-14 text-center">
                  <span className="material-symbols-outlined mb-2 block text-4xl text-outline" aria-hidden="true">inventory_2</span>
                  <p className="font-semibold text-on-surface">{t('inventory.empty')}</p>
                  <p className="mt-1 text-sm text-on-surface-variant">{t('inventory.emptyHelp')}</p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-3 border-t border-outline-variant/20 px-space-md py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-on-surface-variant" aria-live="polite">
          {t('inventory.page', { page: pagination?.current_page || 1, pages: pagination?.total_pages || 0, count: pagination?.count || 0 })}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={isLoading || !pagination?.previous}
            onClick={() => onPageChange(Math.max(1, (pagination?.current_page || 1) - 1))}
            className="h-9 rounded-lg border border-outline-variant/50 px-3 text-sm font-semibold text-on-surface disabled:opacity-40"
          >
            {t('common.previous')}
          </button>
          <button
            type="button"
            disabled={isLoading || !pagination?.next}
            onClick={() => onPageChange((pagination?.current_page || 1) + 1)}
            className="h-9 rounded-lg border border-outline-variant/50 px-3 text-sm font-semibold text-on-surface disabled:opacity-40"
          >
            {t('common.next')}
          </button>
        </div>
      </div>
    </section>
  );
}

function Summary({ label, value }) {
  return (
    <div className="rounded-lg border border-outline-variant/30 bg-surface-container-lowest p-3">
      <p className="font-label-sm text-on-surface-variant">{label}</p>
      <p className="mt-1 font-headline-md text-on-surface">{value}</p>
    </div>
  );
}
