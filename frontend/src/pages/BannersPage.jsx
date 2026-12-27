import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../api/client';
import { formatApiError } from '../utils/apiError';
import { mediaUrl } from '../utils/mediaUrl';

function bannerImage(row) {
  return mediaUrl(row?.image_display_url || row?.image_url || '');
}

export default function BannersPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const emptyForm = {
    kicker: '',
    title: '',
    body: '',
    cta_label: t('banners.defaultCta'),
    cta_href: '/shop',
    image_url: '',
    alt_text: '',
    sort_order: 0,
    is_active: true,
  };
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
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
    setForm({ ...emptyForm, sort_order: banners.length, cta_label: t('banners.defaultCta') });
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
    setForm({ ...emptyForm, cta_label: t('banners.defaultCta') });
    setFile(null);
    setError('');
  }

  async function save(event) {
    event.preventDefault();
    if (!form.title.trim()) {
      setError(t('banners.titleRequired'));
      return;
    }
    if (editingId === 'new' && !file && !form.image_url.trim()) {
      setError(t('banners.imageRequired'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload = {
        kicker: form.kicker.trim(),
        title: form.title.trim(),
        body: form.body.trim(),
        cta_label: form.cta_label.trim() || t('banners.defaultCta'),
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
      setError(formatApiError(err, t('banners.saveFailed')));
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
      setError(formatApiError(err, t('banners.updateFailed')));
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
      setError(formatApiError(err, t('banners.reorderFailed')));
    } finally {
      setBusy(false);
    }
  }

  async function remove(row) {
    if (!window.confirm(t('banners.removeConfirm', { title: row.title }))) return;
    setBusy(true);
    setError('');
    try {
      await apiClient.delete(`/api/shop-banners/${row.id}/`);
      await queryClient.invalidateQueries({ queryKey: ['shop-banners-admin'] });
      await queryClient.invalidateQueries({ queryKey: ['shop-banners'] });
      if (editingId === row.id) cancel();
    } catch (err) {
      setError(formatApiError(err, t('banners.removeFailed')));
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
          <h1 className="font-headline-lg text-headline-sm sm:text-headline-lg">{t('banners.title')}</h1>
          <p className="font-body-sm text-on-surface-variant">{t('banners.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/" className="h-10 px-3 rounded-lg border border-outline-variant/50 text-sm font-semibold inline-flex items-center">
            {t('banners.viewShop')}
          </Link>
          <button type="button" onClick={startCreate} className="h-10 px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold">
            {t('banners.addSlide')}
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-error-container text-on-error-container rounded-lg p-3 text-sm">{error}</div>
      )}

      {editingId && (
        <form onSubmit={save} className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-md sm:p-space-lg grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wider">{t('banners.kicker')}
              <input value={form.kicker} onChange={(e) => setForm({ ...form, kicker: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wider">{t('banners.slideTitle')}
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wider">{t('banners.body')}
              <textarea rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="mt-1 w-full p-3 rounded-lg bg-surface-container-low resize-none" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-semibold uppercase tracking-wider">{t('banners.buttonLabel')}
                <input value={form.cta_label} onChange={(e) => setForm({ ...form, cta_label: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
              </label>
              <label className="block text-xs font-semibold uppercase tracking-wider">{t('banners.buttonLink')}
                <input value={form.cta_href} onChange={(e) => setForm({ ...form, cta_href: e.target.value })} placeholder="/shop" className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
              </label>
            </div>
            <label className="block text-xs font-semibold uppercase tracking-wider">{t('banners.altText')}
              <input value={form.alt_text} onChange={(e) => setForm({ ...form, alt_text: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-semibold uppercase tracking-wider">{t('banners.order')}
                <input type="number" min="0" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
              </label>
              <label className="flex items-center gap-2 mt-6 text-sm font-semibold">
                <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                {t('banners.activeOnShop')}
              </label>
            </div>
          </div>
          <div className="space-y-3">
            <div className="aspect-video rounded-lg overflow-hidden border border-outline-variant/30 bg-surface-container-low">
              {previewSrc ? (
                <img src={previewSrc} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-outline">{t('banners.noImage')}</div>
              )}
            </div>
            <label className="block text-xs font-semibold uppercase tracking-wider">{t('banners.uploadPhoto')}
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => setFile(e.target.files?.[0] || null)} className="mt-1 block w-full text-sm" />
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wider">{t('banners.orImageUrl')}
              <input value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-lg bg-surface-container-low" />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={cancel} className="h-10 px-4 rounded-lg border text-sm font-semibold">{t('common.cancel')}</button>
              <button type="submit" disabled={busy} className="h-10 px-5 rounded-lg bg-primary text-on-primary text-sm font-semibold">
                {busy ? t('common.saving') : editingId === 'new' ? t('banners.createSlide') : t('banners.saveSlide')}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="space-y-2">
        {isLoading && <p className="text-on-surface-variant">{t('banners.loading')}</p>}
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
                <span className="font-mono text-[10px] uppercase text-on-surface-variant">{row.kicker || t('banners.slide')}</span>
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${row.is_active ? 'bg-[#ecfdf5] text-[#047857]' : 'bg-error-container text-on-error-container'}`}>
                  {row.is_active ? t('banners.live') : t('banners.hidden')}
                </span>
              </div>
              <h2 className="font-headline-sm truncate">{row.title}</h2>
              <p className="text-sm text-on-surface-variant line-clamp-2">{row.body}</p>
            </div>
            <div className="flex sm:flex-col gap-1 shrink-0">
              <button type="button" disabled={busy || index === 0} onClick={() => move(row, -1)} className="h-8 px-2 rounded border text-xs font-semibold disabled:opacity-40">{t('common.up')}</button>
              <button type="button" disabled={busy || index === banners.length - 1} onClick={() => move(row, 1)} className="h-8 px-2 rounded border text-xs font-semibold disabled:opacity-40">{t('common.down')}</button>
              <button type="button" disabled={busy} onClick={() => startEdit(row)} className="h-8 px-2 rounded border text-xs font-semibold">{t('common.edit')}</button>
              <button type="button" disabled={busy} onClick={() => toggleActive(row)} className="h-8 px-2 rounded border text-xs font-semibold">{row.is_active ? t('common.hide') : t('common.show')}</button>
              <button type="button" disabled={busy} onClick={() => remove(row)} className="h-8 px-2 rounded border text-xs font-semibold text-error">{t('common.remove')}</button>
            </div>
          </article>
        ))}
        {!isLoading && banners.length === 0 && (
          <p className="text-center py-12 text-on-surface-variant">{t('banners.empty')}</p>
        )}
      </div>
    </main>
  );
}
