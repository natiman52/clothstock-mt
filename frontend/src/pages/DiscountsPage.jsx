import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth, useStore } from '../context';
import apiClient from '../api/client';
import { formatApiError } from '../utils/apiError';
import formatMoney from '../utils/formatMoney';

const emptyForm = {
  name: '',
  discount_type: 'PERCENT',
  value: '',
  store: '',
  variant_ids: [],
  is_active: true,
  one_shot: false,
};

export default function DiscountsPage() {
  const { t } = useTranslation();
  const { isOwner } = useAuth();
  const { storesList } = useStore();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [variantSearch, setVariantSearch] = useState('');

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['discounts'],
    queryFn: () => apiClient.get('/api/discounts/?ordering=-created_at'),
  });

  const { data: variantsData } = useQuery({
    queryKey: ['variants-for-discounts'],
    queryFn: () => apiClient.get('/api/variants/?is_active=true&limit=200').catch(() => []),
  });

  const discounts = useMemo(
    () => data?.results || (Array.isArray(data) ? data : []),
    [data],
  );
  const allVariants = useMemo(
    () => variantsData?.results || (Array.isArray(variantsData) ? variantsData : []),
    [variantsData],
  );

  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const filteredVariantsPicker = useMemo(() => {
    const q = variantSearch.trim().toLowerCase();
    if (!q) return allVariants.slice(0, 30);
    return allVariants
      .filter((v) =>
        `${v.sku} ${v.product_name || ''} ${v.size || ''} ${v.color || ''}`.toLowerCase().includes(q),
      )
      .slice(0, 30);
  }, [allVariants, variantSearch]);

  const filteredDiscounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return discounts.filter((row) => {
      if (statusFilter === 'active' && !row.is_active) return false;
      if (statusFilter === 'inactive' && row.is_active) return false;
      if (sourceFilter !== 'all' && row.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        row.name?.toLowerCase().includes(q) ||
        row.created_by_name?.toLowerCase().includes(q) ||
        row.customer_name?.toLowerCase().includes(q) ||
        row.customer_phone?.toLowerCase().includes(q)
      );
    });
  }, [discounts, search, statusFilter, sourceFilter]);

  function toggleVariantId(id) {
    setForm((prev) => {
      const exists = prev.variant_ids.includes(id);
      return {
        ...prev,
        variant_ids: exists
          ? prev.variant_ids.filter((item) => item !== id)
          : [...prev.variant_ids, id],
      };
    });
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const numValue = Number(form.value);
    if (Number.isNaN(numValue) || numValue < 0) {
      setError(t('discounts.valueRequired'));
      setBusy(false);
      return;
    }
    if (form.discount_type === 'PERCENT' && numValue > 100) {
      setError(t('discounts.percentMax'));
      setBusy(false);
      return;
    }

    const payload = {
      name: form.name.trim(),
      discount_type: form.discount_type,
      value: numValue,
      store: form.store ? Number(form.store) : null,
      variant_ids: form.variant_ids,
      is_active: form.is_active,
      one_shot: form.one_shot,
      source: isOwner ? 'ADMIN' : 'POS_ADHOC',
    };

    try {
      if (editingId) {
        await apiClient.patch(`/api/discounts/${editingId}/`, payload);
        setNotice(t('discounts.updated'));
      } else {
        await apiClient.post('/api/discounts/', payload);
        setNotice(t('discounts.created'));
      }
      setForm(emptyForm);
      setEditingId(null);
      setVariantSearch('');
      await queryClient.invalidateQueries({ queryKey: ['discounts'] });
    } catch (err) {
      setError(formatApiError(err, t('discounts.saveFailed')));
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(row) {
    setError('');
    try {
      await apiClient.patch(`/api/discounts/${row.id}/`, { is_active: !row.is_active });
      await queryClient.invalidateQueries({ queryKey: ['discounts'] });
    } catch (err) {
      setError(formatApiError(err, t('discounts.statusFailed')));
    }
  }

  async function remove(id) {
    setError('');
    try {
      await apiClient.delete(`/api/discounts/${id}/`);
      if (editingId === id) {
        setEditingId(null);
        setForm(emptyForm);
      }
      await queryClient.invalidateQueries({ queryKey: ['discounts'] });
    } catch (err) {
      setError(formatApiError(err, t('discounts.deleteFailed')));
    }
  }

  function startEdit(row) {
    setError('');
    setNotice('');
    setEditingId(row.id);
    setForm({
      name: row.name || '',
      discount_type: row.discount_type || 'PERCENT',
      value: row.value ?? '',
      store: row.store ? String(row.store) : '',
      variant_ids: Array.isArray(row.variant_ids) ? row.variant_ids.map(String) : [],
      is_active: Boolean(row.is_active),
      one_shot: Boolean(row.one_shot),
    });
  }

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-6xl w-full mx-auto pb-24 md:pb-12 space-y-space-md">
      <div className="bg-surface-container-lowest p-space-md sm:p-space-lg rounded-xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <p className="font-label-sm uppercase tracking-wider text-secondary font-semibold">{t('discounts.kicker')}</p>
          <h1 className="font-headline-lg text-on-surface mt-0.5">{t('discounts.title')}</h1>
          <p className="text-sm text-on-surface-variant mt-1">
            {t('discounts.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          className="h-10 px-3 bg-surface-container hover:bg-surface-container-high rounded-lg text-on-surface text-sm font-medium cursor-pointer self-start"
        >
          {t('common.refresh')}
        </button>
      </div>

      {error && <p className="rounded-lg bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {notice && <p className="rounded-lg bg-[#ecfdf5] p-3 text-sm text-[#047857]">{notice}</p>}

      {isOwner && (
        <form onSubmit={submit} className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-md space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-headline-sm text-on-surface">
              {editingId ? t('discounts.edit') : t('discounts.createNew')}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm(emptyForm);
                }}
                className="text-xs text-on-surface-variant underline cursor-pointer"
              >
                {t('discounts.cancelEditing')}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={t('discounts.namePlaceholder')}
              className="h-10 px-3 rounded-lg bg-surface-container-low lg:col-span-2"
            />
            <select
              value={form.discount_type}
              onChange={(e) => setForm({ ...form, discount_type: e.target.value })}
              className="h-10 px-3 rounded-lg bg-surface-container-low"
            >
              <option value="PERCENT">{t('discounts.percent')}</option>
              <option value="AMOUNT">{t('discounts.fixedAmount')}</option>
            </select>
            <input
              required
              type="number"
              min="0"
              max={form.discount_type === 'PERCENT' ? '100' : undefined}
              step="0.01"
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
              placeholder={form.discount_type === 'PERCENT' ? t('discounts.valuePercent') : t('discounts.amountErn')}
              className="h-10 px-3 rounded-lg bg-surface-container-low font-mono"
            />
            <select
              value={form.store}
              onChange={(e) => setForm({ ...form, store: e.target.value })}
              className="h-10 px-3 rounded-lg bg-surface-container-low"
            >
              <option value="">{t('common.allStores')}</option>
              {storesList.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.code} — {store.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2 border-t border-outline-variant/20 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                {t('discounts.scopeHint')}
              </span>
              {form.variant_ids.length > 0 && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, variant_ids: [] })}
                  className="text-xs text-error hover:underline cursor-pointer"
                >
                  {t('discounts.clearSelected', { count: form.variant_ids.length })}
                </button>
              )}
            </div>
            <input
              type="text"
              value={variantSearch}
              onChange={(e) => setVariantSearch(e.target.value)}
              placeholder={t('discounts.searchSkus')}
              className="w-full sm:w-80 h-9 px-3 rounded-lg bg-surface-container-low text-sm"
            />
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
              {filteredVariantsPicker.map((variant) => {
                const vid = String(variant.id);
                const selected = form.variant_ids.includes(vid);
                return (
                  <button
                    key={vid}
                    type="button"
                    onClick={() => toggleVariantId(vid)}
                    className={`px-2 py-1 rounded text-xs font-mono border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container-low text-on-surface border-outline-variant/40 hover:bg-surface-container'
                    }`}
                    title={`${variant.product_name || ''} (${variant.size}/${variant.color})`}
                  >
                    {variant.sku}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-4 text-sm">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                />
                <span>{t('discounts.activeImmediately')}</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.one_shot}
                  onChange={(e) => setForm({ ...form, one_shot: e.target.checked })}
                />
                <span>{t('discounts.oneShot')}</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="h-10 px-6 rounded-lg bg-primary text-on-primary font-semibold disabled:opacity-50 cursor-pointer"
            >
              {busy ? t('common.saving') : editingId ? t('discounts.saveChanges') : t('discounts.create')}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filters */}
      <div className="bg-surface-container-lowest p-space-sm sm:p-space-md rounded-xl shadow-sm flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('discounts.searchPlaceholder')}
          className="h-10 flex-1 min-w-[200px] px-3 rounded-lg bg-surface-container-low"
        />
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="h-10 px-3 rounded-lg bg-surface-container-low text-sm"
        >
          <option value="all">{t('discounts.allSources')}</option>
          <option value="ADMIN">{t('discounts.admin')}</option>
          <option value="POS_ADHOC">{t('discounts.posAdhoc')}</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 px-3 rounded-lg bg-surface-container-low text-sm"
        >
          <option value="all">{t('common.allStatus')}</option>
          <option value="active">{t('common.active')}</option>
          <option value="inactive">{t('common.inactive')}</option>
        </select>
      </div>

      {/* Discounts Table */}
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-container-low text-on-surface-variant">
            <tr>
              <th className="p-3">{t('common.discount')}</th>
              <th className="p-3">{t('discounts.rule')}</th>
              <th className="p-3">{t('discounts.scope')}</th>
              <th className="p-3">{t('discounts.attribution')}</th>
              <th className="p-3">{t('common.status')}</th>
              <th className="p-3 text-right">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr><td colSpan={6} className="p-6 text-center text-on-surface-variant">{t('common.loading')}</td></tr>
            )}
            {filteredDiscounts.map((row) => (
              <tr key={row.id} className="border-t border-outline-variant/20 hover:bg-surface-container-low/40">
                <td className="p-3">
                  <div className="font-semibold text-on-surface">{row.name}</div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-mono">
                    <span className={`px-1.5 py-0.5 rounded font-bold ${row.source === 'POS_ADHOC' ? 'bg-amber-100 text-amber-800' : 'bg-secondary-fixed text-on-secondary-fixed'}`}>
                      {row.source === 'POS_ADHOC' ? t('discounts.posAdhoc') : row.source === 'ADMIN' ? t('discounts.admin') : row.source}
                    </span>
                    {row.one_shot && (
                      <span className="px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant">
                        {t('discounts.oneShotUpper')}
                      </span>
                    )}
                    <span className="text-outline">{t('common.uses', { count: row.usage_count || 0 })}</span>
                  </div>
                </td>
                <td className="p-3 font-mono font-semibold">
                  {row.discount_type === 'PERCENT' ? `${row.value}%` : formatMoney(row.value)}
                </td>
                <td className="p-3 text-xs">
                  <div className="text-on-surface-variant mb-0.5">
                    {row.store_name || t('common.allStores')}
                  </div>
                  {row.variants_detail?.length ? (
                    <div className="flex flex-wrap gap-1">
                      {row.variants_detail.slice(0, 3).map((v) => (
                        <span key={v.id} className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface-container text-on-surface">
                          {v.sku}
                        </span>
                      ))}
                      {row.variants_detail.length > 3 && (
                        <span className="text-[10px] text-outline">{t('common.more', { count: row.variants_detail.length - 3 })}</span>
                      )}
                    </div>
                  ) : (
                    <span className="text-outline">{t('common.wholeSale')}</span>
                  )}
                </td>
                <td className="p-3 text-xs">
                  <div>{t('discounts.by', { name: row.created_by_name || t('common.system') })}</div>
                  <div className="text-outline font-mono text-[11px]">
                    {row.created_at ? new Date(row.created_at).toLocaleString() : '—'}
                  </div>
                  {(row.customer_name || row.customer_phone) && (
                    <div className="text-secondary font-mono text-[11px]">
                      {t('discounts.customer', { value: [row.customer_name, row.customer_phone].filter(Boolean).join(' · ') })}
                    </div>
                  )}
                </td>
                <td className="p-3">
                  <span className={`font-mono text-[10px] px-2 py-0.5 rounded font-bold ${row.is_active ? 'bg-[#ecfdf5] text-[#047857]' : 'bg-surface-container text-on-surface-variant'}`}>
                    {row.is_active ? t('common.activeUpper') : t('common.inactiveUpper')}
                  </span>
                </td>
                <td className="p-3 text-right space-x-2 whitespace-nowrap">
                  {isOwner && (
                    <>
                      <button type="button" className="text-primary text-xs font-semibold cursor-pointer hover:underline" onClick={() => startEdit(row)}>
                        {t('common.edit')}
                      </button>
                      <button type="button" className="text-xs font-semibold cursor-pointer hover:underline" onClick={() => toggleActive(row)}>
                        {row.is_active ? t('common.deactivate') : t('common.activate')}
                      </button>
                      <button type="button" className="text-error text-xs font-semibold cursor-pointer hover:underline" onClick={() => remove(row.id)}>
                        {t('common.delete')}
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {!isLoading && filteredDiscounts.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-on-surface-variant">
                  {t('discounts.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
