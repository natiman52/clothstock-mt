import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import apiClient from '../../api/client';
import { mediaUrl, productCoverUrl } from '../../utils/mediaUrl';
import { formatShopPrice, productOptions, shopHeaders } from './content';

export default function ShopProductPage() {
  const { productId } = useParams();
  const { data: product, isLoading, isError } = useQuery({
    queryKey: ['shop-product', productId],
    queryFn: () => apiClient.get(`/api/products/${productId}/`, { headers: shopHeaders }),
    enabled: Boolean(productId),
  });
  const images = product?.images || [];
  const [activeImage, setActiveImage] = useState('');
  const [size, setSize] = useState('');
  const [color, setColor] = useState('');
  const cover = activeImage || productCoverUrl(product);
  const variants = useMemo(
    () => (product?.variants || []).filter((row) => row.is_active !== false),
    [product],
  );
  const sizes = productOptions(product, 'size');
  const colors = productOptions(product, 'color');
  const selected = useMemo(() => {
    const sized = size || variants[0]?.size;
    const colored = color
      || variants.find((row) => row.size === sized)?.color
      || variants[0]?.color;
    return variants.find((row) => row.size === sized && row.color === colored) || variants[0];
  }, [variants, size, color]);
  const price = formatShopPrice(selected?.price ?? 0);
  const stockRows = (selected?.store_stock || []).filter((row) => row.store_id && Number(row.quantity || 0) > 0);

  if (isLoading) {
    return <main className="flex-1 max-w-6xl mx-auto px-gutter-xl py-section">Loading…</main>;
  }
  if (isError || !product) {
    return (
      <main className="flex-1 max-w-6xl mx-auto px-gutter-xl py-section">
        <p>This product is not available.</p>
        <Link to="/shop" className="text-shop-primary shop-label">Browse catalog</Link>
      </main>
    );
  }

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-page-margin md:px-gutter-xl py-gutter-lg md:py-section">
      <nav className="mb-gutter-lg flex items-center gap-2 text-[13px] text-shop-on-surface-variant">
        <Link to="/shop" className="hover:text-shop-primary">Shop</Link>
        <span>/</span>
        {product.category_name && (
          <>
            <Link to={`/shop?category=${encodeURIComponent(product.category_name)}`} className="hover:text-shop-primary">
              {product.category_name}
            </Link>
            <span>/</span>
          </>
        )}
        <span className="text-shop-on-surface">{product.name}</span>
      </nav>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-xl md:gap-section items-start">
        <section aria-label="Product gallery" className="md:col-span-6 flex flex-col gap-gutter-md">
          <div className="aspect-square rounded-lg overflow-hidden border border-shop-outline-variant bg-shop-surface-low">
            {cover ? (
              <img src={mediaUrl(cover)} alt={product.name} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-shop-outline">No photo</div>
            )}
          </div>
          {images.length > 1 && (
            <div className="grid grid-cols-4 gap-gutter-sm">
              {images.slice(0, 8).map((image) => {
                const selectedImage = (activeImage || productCoverUrl(product)) === image.image_url;
                return (
                  <button
                    key={image.id}
                    type="button"
                    onClick={() => setActiveImage(image.image_url)}
                    className={`aspect-square rounded overflow-hidden ${selectedImage ? 'border-2 border-shop-primary' : 'border border-shop-outline-variant'}`}
                  >
                    <img src={mediaUrl(image.image_url)} alt="" className="w-full h-full object-cover" />
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="md:col-span-6 flex flex-col gap-gutter-lg">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wide text-shop-on-surface-variant mb-2">
              {product.category_name || 'Apparel'}
              {product.style_code ? ` · ${product.style_code}` : ''}
            </p>
            <h1 className="shop-headline text-shop-on-surface text-balance">{product.name}</h1>
            <p className="mt-3 font-mono text-[22px] tabular-nums text-shop-on-surface">{price || 'See staff'}</p>
            <p className="mt-3 text-[15px] leading-6 text-shop-on-surface-variant">
              {product.description || 'Available for in-store purchase. Choose a size and color to see which shops currently hold it.'}
            </p>
          </div>

          {sizes.length > 0 && (
            <div>
              <h2 className="shop-label text-[12px] uppercase mb-2">Size</h2>
              <div className="flex flex-wrap gap-2">
                {sizes.map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setSize(value)}
                    className={`min-w-12 h-10 px-3 rounded border shop-label text-[13px] ${
                      (size || selected?.size) === value
                        ? 'bg-shop-primary text-shop-on-primary border-shop-primary'
                        : 'bg-shop-surface-lowest border-shop-outline-variant'
                    }`}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>
          )}

          {colors.length > 0 && (
            <div>
              <h2 className="shop-label text-[12px] uppercase mb-2">Color</h2>
              <div className="flex flex-wrap gap-2">
                {colors.map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setColor(value)}
                    className={`h-10 px-4 rounded border shop-label text-[13px] ${
                      (color || selected?.color) === value
                        ? 'bg-shop-primary text-shop-on-primary border-shop-primary'
                        : 'bg-shop-surface-lowest border-shop-outline-variant'
                    }`}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selected && (
            <p className="font-mono text-[12px] text-shop-on-surface-variant">
              SKU {selected.sku}
              {selected.barcode ? ` · ${selected.barcode}` : ''}
            </p>
          )}

          <div className="rounded-lg border border-shop-outline-variant bg-shop-surface-low overflow-hidden">
            <div className="px-4 py-3 border-b border-shop-outline-variant">
              <h2 className="shop-title text-[15px]">Available in store</h2>
              <p className="text-[12px] text-shop-on-surface-variant">Live counts for the selected size and color.</p>
            </div>
            <div className="divide-y divide-shop-outline-variant">
              {stockRows.map((row) => (
                <div key={row.store_id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="shop-label text-[13px]">{row.store_name}</p>
                    <p className="text-[12px] text-shop-on-surface-variant">{row.store_code}</p>
                  </div>
                  <span className="font-mono text-[12px] text-shop-success">{row.quantity} in stock</span>
                </div>
              ))}
              {stockRows.length === 0 && (
                <p className="px-4 py-4 text-[14px] text-shop-on-surface-variant">Not currently on a retail floor. Ask staff about incoming stock.</p>
              )}
            </div>
            <div className="p-4">
              <Link
                to={stockRows[0] ? `/shop?store=${stockRows[0].store_id}` : '/shop'}
                className="w-full inline-flex items-center justify-center px-5 py-3 rounded-full bg-shop-primary text-shop-on-primary shop-label text-[14px]"
              >
                Shop this store
              </Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
