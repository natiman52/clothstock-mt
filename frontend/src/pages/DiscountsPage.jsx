import { useMemo, useState } from 'react';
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
      setError('Discount value must be zero or positive.');
      setBusy(false);
      return;
    }
    if (form.discount_type === 'PERCENT' && numValue > 100) {
      setError('Percentage discount cannot exceed 100%.');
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
        setNotice('Discount updated.');
      } else {
        await apiClient.post('/api/discounts/', payload);
        setNotice('Discount created and queued for POS sync.');
      }
      setForm(emptyForm);
      setEditingId(null);
      setVariantSearch('');
      await queryClient.invalidateQueries({ queryKey: ['discounts'] });
    } catch (err) {
      setError(formatApiError(err, 'Could not save the discount.'));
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
      setError(formatApiError(err, 'Could not update discount status.'));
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
      setError(formatApiError(err, 'Could not delete that discount.'));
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
          <p className="font-label-sm uppercase tracking-wider text-secondary font-semibold">Commerce &amp; Promotions</p>
          <h1 className="font-headline-lg text-on-surface mt-0.5">Discounts</h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Create catalog or variant-scoped discounts synced to POS terminals, and audit ad-hoc worker discounts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          className="h-10 px-3 bg-surface-container hover:bg-surface-container-high rounded-lg text-on-surface text-sm font-medium cursor-pointer self-start"
        >
          Refresh
        </button>
      </div>

      {error && <p className="rounded-lg bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {notice && <p className="rounded-lg bg-[#ecfdf5] p-3 text-sm text-[#047857]">{notice}</p>}

      {isOwner && (
        <form onSubmit={submit} className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-md space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-headline-sm text-on-surface">
              {editingId ? 'Edit Discount' : 'New Catalog Discount'}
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
                Cancel editing
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Discount name (e.g. Winter 15%)"
              className="h-10 px-3 rounded-lg bg-surface-container-low lg:col-span-2"
            />
            <select
              value={form.discount_type}
              onChange={(e) => setForm({ ...form, discount_type: e.target.value })}
              className="h-10 px-3 rounded-lg bg-surface-container-low"
            >
              <option value="PERCENT">Percent (%)</option>
              <option value="AMOUNT">Fixed amount (ERN)</option>
            </select>
            <input
              required
              type="number"
              min="0"
              max={form.discount_type === 'PERCENT' ? '100' : undefined}
              step="0.01"
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
              placeholder={form.discount_type === 'PERCENT' ? 'Value (%)' : 'Amount (ERN)'}
              className="h-10 px-3 rounded-lg bg-surface-container-low font-mono"
            />
            <select
              value={form.store}
              onChange={(e) => setForm({ ...form, store: e.target.value })}
              className="h-10 px-3 rounded-lg bg-surface-container-low"
            >
              <option value="">All stores</option>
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
                Scope to specific variants (optional — leave empty for whole sale)
              </span>
              {form.variant_ids.length > 0 && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, variant_ids: [] })}
                  className="text-xs text-error hover:underline cursor-pointer"
                >
                  Clear {form.variant_ids.length} selected
                </button>
              )}
            </div>
            <input
              type="text"
              value={variantSearch}
              onChange={(e) => setVariantSearch(e.target.value)}
              placeholder="Search SKUs to scope this discount..."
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
                <span>Active immediately</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.one_shot}
                  onChange={(e) => setForm({ ...form, one_shot: e.target.checked })}
                />
                <span>One-shot (auto-deactivate after first sale)</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="h-10 px-6 rounded-lg bg-primary text-on-primary font-semibold disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Saving…' : editingId ? 'Save Changes' : 'Create Discount'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filters */}
      <div className="bg-surface-container-lowest p-space-sm sm:p-space-md rounded-xl shadow-sm flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search discount, creator, customer..."
          className="h-10 flex-1 min-w-[200px] px-3 rounded-lg bg-surface-container-low"
        />
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="h-10 px-3 rounded-lg bg-surface-container-low text-sm"
        >
          <option value="all">All Sources</option>
          <option value="ADMIN">Admin</option>
          <option value="POS_ADHOC">POS Ad-hoc</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 px-3 rounded-lg bg-surface-container-low text-sm"
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {/* Discounts Table */}
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-container-low text-on-surface-variant">
            <tr>
              <th className="p-3">Discount</th>
              <th className="p-3">Rule</th>
              <th className="p-3">Scope &amp; Variants</th>
              <th className="p-3">Attribution &amp; Audit</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr><td colSpan={6} className="p-6 text-center text-on-surface-variant">Loading…</td></tr>
            )}
            {filteredDiscounts.map((row) => (
              <tr key={row.id} className="border-t border-outline-variant/20 hover:bg-surface-container-low/40">
                <td className="p-3">
                  <div className="font-semibold text-on-surface">{row.name}</div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-mono">
                    <span className={`px-1.5 py-0.5 rounded font-bold ${row.source === 'POS_ADHOC' ? 'bg-amber-100 text-amber-800' : 'bg-secondary-fixed text-on-secondary-fixed'}`}>
                      {row.source}
                    </span>
                    {row.one_shot && (
                      <span className="px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant">
                        ONE-SHOT
                      </span>
                    )}
                    <span className="text-outline">{row.usage_count || 0} uses</span>
                  </div>
                </td>
                <td className="p-3 font-mono font-semibold">
                  {row.discount_type === 'PERCENT' ? `${row.value}%` : formatMoney(row.value)}
                </td>
                <td className="p-3 text-xs">
                  <div className="text-on-surface-variant mb-0.5">
                    {row.store_name || 'All stores'}
                  </div>
                  {row.variants_detail?.length ? (
                    <div className="flex flex-wrap gap-1">
                      {row.variants_detail.slice(0, 3).map((v) => (
                        <span key={v.id} className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface-container text-on-surface">
                          {v.sku}
                        </span>
                      ))}
                      {row.variants_detail.length > 3 && (
                        <span className="text-[10px] text-outline">+{row.variants_detail.length - 3} more</span>
                      )}
                    </div>
                  ) : (
                    <span className="text-outline">Whole sale</span>
                  )}
                </td>
                <td className="p-3 text-xs">
                  <div>By: <span className="font-mono font-semibold">{row.created_by_name || 'System'}</span></div>
                  <div className="text-outline font-mono text-[11px]">
                    {row.created_at ? new Date(row.created_at).toLocaleString() : '—'}
                  </div>
                  {(row.customer_name || row.customer_phone) && (
                    <div className="text-secondary font-mono text-[11px]">
                      Customer: {[row.customer_name, row.customer_phone].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </td>
                <td className="p-3">
                  <span className={`font-mono text-[10px] px-2 py-0.5 rounded font-bold ${row.is_active ? 'bg-[#ecfdf5] text-[#047857]' : 'bg-surface-container text-on-surface-variant'}`}>
                    {row.is_active ? 'ACTIVE' : 'INACTIVE'}
                  </span>
                </td>
                <td className="p-3 text-right space-x-2 whitespace-nowrap">
                  {isOwner && (
                    <>
                      <button type="button" className="text-primary text-xs font-semibold cursor-pointer hover:underline" onClick={() => startEdit(row)}>
                        Edit
                      </button>
                      <button type="button" className="text-xs font-semibold cursor-pointer hover:underline" onClick={() => toggleActive(row)}>
                        {row.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                      <button type="button" className="text-error text-xs font-semibold cursor-pointer hover:underline" onClick={() => remove(row.id)}>
                        Delete
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {!isLoading && filteredDiscounts.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-on-surface-variant">
                  No discounts match the selected filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
