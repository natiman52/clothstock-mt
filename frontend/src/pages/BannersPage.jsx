import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../api/client';
import { formatApiError } from '../utils/apiError';
import { mediaUrl } from '../utils/mediaUrl';

const EMPTY = {
  kicker: '',
  title: '',
  body: '',
  cta_label: 'Browse store stock',
  cta_href: '/shop',
  image_url: '',
  alt_text: '',
  sort_order: 0,
  is_active: true,
};

function bannerImage(row) {
  return mediaUrl(row?.image_display_url || row?.image_url || '');
}

export default function BannersPage() {
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['shop-banners-admin'],
    queryFn: () => apiClient.get('/api/shop-banners/'),
  });
  const banners = useMemo(() => {
    const list = Array.isArray(data) ? data : (data?.results || []);
    return [...list].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id);
  }, [data]);

  function startCreate() {
    setEditingId('new');
    setForm({ ...EMPTY, sort_order: banners.length });
    setFile(null);
    setError('');
  }

  function startEdit(row) {
    setEditingId(row.id);
    setForm({
      kicker: row.kicker || '',
      title: row.title || '',
      body: row.body || '',
      cta_label: row.cta_label || '',
      cta_href: row.cta_href || '/shop',
      image_url: row.image_url || '',
      alt_text: row.alt_text || '',
      sort_order: row.sort_order ?? 0,
      is_active: row.is_active !== false,
    });
    setFile(null);
    setError('');
  }

  function cancel() {
    setEditingId(null);
    setForm(EMPTY);
    setFile(null);
    setError('');
  }

  async function save(event) {
    event.preventDefault();
    if (!form.title.trim()) {
      setError('Title is required.');
      return;
    }
    if (editingId === 'new' && !file && !form.image_url.trim()) {
      setError('Upload a photo or paste an image URL.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload = {
        kicker: form.kicker.trim(),
        title: form.title.trim(),
        body: form.body.trim(),
        cta_label: form.cta_label.trim() || 'Browse store stock',
        cta_href: form.cta_href.trim() || '/shop',
        image_url: form.image_url.trim(),
        alt_text: form.alt_text.trim(),
        sort_order: Number(form.sort_order) || 0,
        is_active: Boolean(form.is_active),
      };
      let body = payload;
      if (file) {
        body = new FormData();
        Object.entries(payload).forEach(([key, value]) => {
          body.append(key, typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value));
        });
        body.append('image', file);
      }
      if (editingId === 'new') {
        await apiClient.post('/api/shop-banners/', body);
      } else {
        await apiClient.patch(`/api/shop-banners/${editingId}/`, body);
      }
      await queryClient.invalidateQueries({ queryKey: ['shop-banners-admin'] });
      await queryClient.invalidateQueries({ queryKey: ['shop-banners'] });
      cancel();
    } catch (err) {
      setError(formatApiError(err, 'Could not save the banner.'));
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(row) {
    setBusy(true);
    setError('');
    try {
      await apiClient.patch(`/api/shop-banners/${row.id}/`, { is_active: !row.is_active });
      await queryClient.invalidateQueries({ queryKey: ['shop-banners-admin'] });
      await queryClient.invalidateQueries({ queryKey: ['shop-banners'] });
    } catch (err) {
      setError(formatApiError(err, 'Could not update the banner.'));
    } finally {
      setBusy(false);
    }
  }

  async function move(row, direction) {
    const index = banners.findIndex((item) => item.id === row.id);
    const next = banners[index + direction];
    if (!next) return;
    setBusy(true);
    try {
      await apiClient.patch(`/api/shop-banners/${row.id}/`, { sort_order: next.sort_order });
      await apiClient.patch(`/api/shop-banners/${next.id}/`, { sort_order: row.sort_order });
      await queryClient.invalidateQueries({ queryKey: ['shop-banners-admin'] });
      await queryClient.invalidateQueries({ queryKey: ['shop-banners'] });
    } catch (err) {
      setError(formatApiError(err, 'Could not reorder banners.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(row) {
    if (!window.confirm(`Remove “${row.title}” from the storefront banner?`)) return;
    setBusy(true);
    setError('');
    try {
      await apiClient.delete(`/api/shop-banners/${row.id}/`);
      await queryClient.invalidateQueries({ queryKey: ['shop-banners-admin'] });
      await queryClient.invalidateQueries({ queryKey: ['shop-banners'] });
      if (editingId === row.id) cancel();
    } catch (err) {
      setError(formatApiError(err, 'Could not remove the banner.'));
    } finally {
      setBusy(false);
    }
  }

  const preview = file ? URL.createObjectURL(file) : bannerImage({ image_display_url: form.image_url, image_url: form.image_url });
  const editingRow = editingId && editingId !== 'new' ? banners.find((row) => row.id === editingId) : null;
  const previewSrc = file ? preview : (editingRow ? bannerImage(editingRow) : preview);

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-5xl w-full mx-auto pb-24 md:pb-12 space-y-space-md">
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-md sm:p-space-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline-lg text-headline-sm sm:text-headline-lg">Storefront banners</h1>
          <p className="font-body-sm text-on-surface-variant">These slides appear on the public home page. Inactive slides stay hidden from shoppers.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/" className="h-10 px-3 rounded-lg border border-outline-variant/50 text-sm font-semibold inline-flex items-center">
            View shop
          </Link>
          <button type="button" onClick={startCreate} className="h-10 px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold">
            Add slide
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-error-container text-on-error-container rounded-lg p-3 text-sm">{error}</div>
      )}

      {editingId && (
        <form onSubmit={save} className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-md sm:p-space-lg grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wider">Kicker
              <input value={form.kicker} onChange={(e) => setForm({ ...form, kicker: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wider">Title
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wider">Body
              <textarea rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="mt-1 w-full p-3 rounded-lg bg-surface-container-low resize-none" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-semibold uppercase tracking-wider">Button label
                <input value={form.cta_label} onChange={(e) => setForm({ ...form, cta_label: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
              </label>
              <label className="block text-xs font-semibold uppercase tracking-wider">Button link
                <input value={form.cta_href} onChange={(e) => setForm({ ...form, cta_href: e.target.value })} placeholder="/shop" className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
              </label>
            </div>
            <label className="block text-xs font-semibold uppercase tracking-wider">Alt text
              <input value={form.alt_text} onChange={(e) => setForm({ ...form, alt_text: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-semibold uppercase tracking-wider">Order
                <input type="number" min="0" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
              </label>
              <label className="flex items-center gap-2 mt-6 text-sm font-semibold">
                <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                Active on shop
              </label>
            </div>
          </div>
          <div className="space-y-3">
            <div className="aspect-video rounded-lg overflow-hidden border border-outline-variant/30 bg-surface-container-low">
              {previewSrc ? (
                <img src={previewSrc} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-outline">No image</div>
              )}
            </div>
            <label className="block text-xs font-semibold uppercase tracking-wider">Upload photo
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => setFile(e.target.files?.[0] || null)} className="mt-1 block w-full text-sm" />
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wider">Or image URL
              <input value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={cancel} className="h-10 px-4 rounded-lg border text-sm font-semibold">Cancel</button>
              <button type="submit" disabled={busy} className="h-10 px-5 rounded-lg bg-primary text-on-primary text-sm font-semibold">
                {busy ? 'Saving…' : editingId === 'new' ? 'Create slide' : 'Save slide'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="space-y-2">
        {isLoading && <p className="text-on-surface-variant">Loading banners…</p>}
        {banners.map((row, index) => (
          <article key={row.id} className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-3 sm:p-4 flex flex-col sm:flex-row gap-3">
            <div className="w-full sm:w-40 h-24 rounded-lg overflow-hidden bg-surface-container-low shrink-0">
              {bannerImage(row) ? (
                <img src={bannerImage(row)} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-outline">
                  <span className="material-symbols-outlined">image</span>
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-[10px] uppercase text-on-surface-variant">{row.kicker || 'Slide'}</span>
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${row.is_active ? 'bg-[#ecfdf5] text-[#047857]' : 'bg-error-container text-on-error-container'}`}>
                  {row.is_active ? 'LIVE' : 'HIDDEN'}
                </span>
              </div>
              <h2 className="font-headline-sm truncate">{row.title}</h2>
              <p className="text-sm text-on-surface-variant line-clamp-2">{row.body}</p>
            </div>
            <div className="flex sm:flex-col gap-1 shrink-0">
              <button type="button" disabled={busy || index === 0} onClick={() => move(row, -1)} className="h-8 px-2 rounded border text-xs font-semibold disabled:opacity-40">Up</button>
              <button type="button" disabled={busy || index === banners.length - 1} onClick={() => move(row, 1)} className="h-8 px-2 rounded border text-xs font-semibold disabled:opacity-40">Down</button>
              <button type="button" disabled={busy} onClick={() => startEdit(row)} className="h-8 px-2 rounded border text-xs font-semibold">Edit</button>
              <button type="button" disabled={busy} onClick={() => toggleActive(row)} className="h-8 px-2 rounded border text-xs font-semibold">{row.is_active ? 'Hide' : 'Show'}</button>
              <button type="button" disabled={busy} onClick={() => remove(row)} className="h-8 px-2 rounded border text-xs font-semibold text-error">Remove</button>
            </div>
          </article>
        ))}
        {!isLoading && banners.length === 0 && (
          <p className="text-center py-12 text-on-surface-variant">No banners yet. Add a slide to populate the shop home hero.</p>
        )}
      </div>
    </main>
  );
}
