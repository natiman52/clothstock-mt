import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import apiClient from '../../api/client';
import { formatApiError } from '../../utils/apiError';
import { mediaUrl } from '../../utils/mediaUrl';

export default function ProductImagesEditor({ productId, images = [] }) {
  const queryClient = useQueryClient();
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['product', productId] });
    await queryClient.invalidateQueries({ queryKey: ['products'] });
  }

  async function upload(files) {
    const list = Array.from(files || []);
    if (!list.length) return;
    setBusy(true);
    setError('');
    try {
      for (const file of list) {
        const body = new FormData();
        body.append('product', productId);
        body.append('image', file);
        body.append('alt_text', file.name.replace(/\.[^.]+$/, ''));
        await apiClient.post('/api/product-images/', body);
      }
      await refresh();
    } catch (err) {
      setError(formatApiError(err, 'Could not upload the image.'));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function makePrimary(image) {
    setBusy(true);
    setError('');
    try {
      await apiClient.patch(`/api/product-images/${image.id}/`, { is_primary: true });
      await refresh();
    } catch (err) {
      setError(formatApiError(err, 'Could not set the cover image.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(image) {
    setBusy(true);
    setError('');
    try {
      await apiClient.delete(`/api/product-images/${image.id}/`);
      await refresh();
    } catch (err) {
      setError(formatApiError(err, 'Could not remove the image.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-md space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-headline-sm">Product photos</h2>
          <p className="font-body-sm text-on-surface-variant">Used on the shop. The primary photo is the cover.</p>
        </div>
        <label className="h-10 px-4 rounded-lg bg-primary text-on-primary text-sm font-semibold inline-flex items-center cursor-pointer disabled:opacity-50">
          {busy ? 'Uploading…' : 'Add photos'}
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            disabled={busy}
            className="sr-only"
            onChange={(event) => upload(event.target.files)}
          />
        </label>
      </div>
      {error && <p className="text-sm text-error">{error}</p>}
      {images.length === 0 ? (
        <p className="text-sm text-on-surface-variant">No photos yet. Add at least one before the shop listing looks complete.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {images.map((image) => (
            <figure key={image.id} className="relative rounded-lg overflow-hidden border border-outline-variant/30 bg-surface-container-low">
              <img src={mediaUrl(image.image_url)} alt={image.alt_text || ''} className="h-32 w-full object-cover" />
              {image.is_primary && (
                <span className="absolute top-1 left-1 text-[10px] font-bold bg-primary text-on-primary px-1.5 py-0.5 rounded">COVER</span>
              )}
              <figcaption className="flex gap-1 p-1">
                {!image.is_primary && (
                  <button type="button" disabled={busy} onClick={() => makePrimary(image)} className="flex-1 h-8 text-[11px] rounded border font-semibold">
                    Cover
                  </button>
                )}
                <button type="button" disabled={busy} onClick={() => remove(image)} className="flex-1 h-8 text-[11px] rounded border text-error font-semibold">
                  Remove
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
