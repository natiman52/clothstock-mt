import { mediaUrl, productCoverUrl } from '../../../utils/mediaUrl';
import { productOptions } from '../content';

export function productGallery(product) {
  const rows = [...(product?.images || [])].sort((a, b) => {
    if (Boolean(a.is_primary) !== Boolean(b.is_primary)) return a.is_primary ? -1 : 1;
    return (a.sort_order ?? 0) - (b.sort_order ?? 0);
  });
  const urls = rows.map((row) => mediaUrl(row.image_url)).filter(Boolean);
  if (urls.length) return urls;
  const cover = productCoverUrl(product);
  return cover ? [cover] : [];
}

export function pickFeaturedProduct(products) {
  const ranked = (products || [])
    .map((product) => ({
      product,
      gallery: productGallery(product),
      colors: productOptions(product, 'color'),
    }))
    .filter((row) => row.gallery.length);
  ranked.sort((a, b) => b.colors.length - a.colors.length);
  return ranked[0]?.product || null;
}

export function imageForColor(product, color) {
  const gallery = productGallery(product);
  if (!gallery.length) return '';
  const colors = productOptions(product, 'color');
  const index = colors.indexOf(color);
  if (index < 0) return gallery[0];
  return gallery[index % gallery.length];
}

export function variantForColor(product, color) {
  const variants = (product?.variants || []).filter((row) => row.is_active !== false);
  if (!variants.length) return null;
  if (!color) return variants[0];
  return variants.find((row) => String(row.color || '').trim() === color) || variants[0];
}
