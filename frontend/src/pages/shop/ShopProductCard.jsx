import { Link } from 'react-router-dom';
import { productCoverUrl } from '../../utils/mediaUrl';
import { formatShopPrice, productPrice } from './content';

export default function ShopProductCard({ product, className = '' }) {
  const cover = productCoverUrl(product);
  const price = formatShopPrice(productPrice(product));
  return (
    <Link
      to={`/shop/${product.id}`}
      className={`h-full bg-shop-surface-lowest border border-shop-outline-variant rounded overflow-hidden flex flex-col hover:border-shop-outline transition-colors ${className}`}
    >
      <div className="aspect-square bg-shop-surface-low border-b border-shop-outline-variant overflow-hidden">
        {cover ? (
          <img src={cover} alt={product.name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-shop-outline">
            <span className="material-symbols-outlined text-[40px]">image</span>
          </div>
        )}
      </div>
      <div className="p-gutter-md md:p-gutter-lg flex flex-col gap-1 flex-1 justify-between">
        <header className="flex flex-col gap-0.5">
          <span className="font-mono text-[11px] leading-[14px] tracking-[0.2px] text-shop-on-surface-variant uppercase">
            {product.category_name || 'Apparel'}
            {product.style_code ? ` · ${product.style_code}` : ''}
          </span>
          <h3 className="shop-title text-[15px] leading-5 text-shop-on-surface">{product.name}</h3>
        </header>
        <div className="pt-gutter-sm flex items-center justify-between">
          <span className="font-mono text-[14px] leading-[18px] text-shop-on-surface tabular-nums">
            {price ? (product.variants?.length > 1 ? `From ${price}` : price) : 'See details'}
          </span>
        </div>
      </div>
    </Link>
  );
}
