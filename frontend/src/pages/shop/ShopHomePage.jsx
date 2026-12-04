import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import apiClient from '../../api/client';
import { mediaUrl } from '../../utils/mediaUrl';
import ShopProductCard from './ShopProductCard';
import { HERO_SLIDES, shopHeaders } from './content';

function BannerCta({ href, className, children }) {
  const to = href || '/shop';
  if (/^https?:\/\//i.test(to)) {
    return <a href={to} className={className}>{children}</a>;
  }
  return <Link to={to} className={className}>{children}</Link>;
}

export default function ShopHomePage() {
  const [slide, setSlide] = useState(0);
  const { data: productsData, isLoading } = useQuery({
    queryKey: ['shop-products'],
    queryFn: () => apiClient.get('/api/products/?is_active=true&page_size=100', { headers: shopHeaders }),
  });
  const { data: bannerData, isError: bannersFailed } = useQuery({
    queryKey: ['shop-banners'],
    queryFn: () => apiClient.get('/api/shop-banners/', { headers: shopHeaders }),
  });
  const products = (productsData?.results || (Array.isArray(productsData) ? productsData : [])).filter(
    (row) => row.is_active !== false,
  );
  const categories = [];
  products.forEach((row) => {
    const name = row.category_name || 'Apparel';
    const found = categories.find((item) => item.name === name);
    if (found) found.count += 1;
    else categories.push({ name, count: 1 });
  });
  const slides = useMemo(() => {
    const list = Array.isArray(bannerData) ? bannerData : (bannerData?.results || []);
    const mapped = list.map((row) => ({
      id: row.id,
      kicker: row.kicker,
      title: row.title,
      body: row.body,
      cta: row.cta_label || 'Browse store stock',
      href: row.cta_href || '/shop',
      image: mediaUrl(row.image_display_url || row.image_url),
      alt: row.alt_text || row.title,
    }));
    if (mapped.length) return mapped;
    return bannersFailed ? HERO_SLIDES : [];
  }, [bannerData, bannersFailed]);
  const current = slides[slide] || slides[0];
  const showSlide = (index) => {
    if (!slides.length) return;
    setSlide((index + slides.length) % slides.length);
  };

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-page-margin md:px-gutter-xl py-gutter-lg md:py-section flex flex-col gap-section">
      {current && (
      <section aria-label="Featured store highlights" className="relative bg-shop-surface-low border border-shop-outline-variant rounded overflow-hidden md:p-gutter-xl">
        <div className="hidden md:grid grid-cols-12 gap-gutter-xl items-center">
          <div className="col-span-5 flex flex-col items-start gap-gutter-lg pr-gutter-md">
            {current.kicker && (
              <span className="px-2.5 py-1 rounded-sm bg-shop-surface-variant text-shop-on-surface-variant font-mono text-[11px] uppercase">
                {current.kicker}
              </span>
            )}
            <h1 className="shop-display text-shop-on-surface text-balance">{current.title}</h1>
            <p className="text-[16px] leading-6 text-shop-on-surface-variant">{current.body}</p>
            <div className="flex items-center gap-gutter-md pt-gutter-xs">
              <BannerCta href={current.href} className="inline-flex items-center justify-center px-5 py-3 rounded-full bg-shop-primary text-shop-on-primary hover:bg-shop-primary-container shop-label text-[14px]">
                {current.cta}
              </BannerCta>
              <Link to="/policies" className="inline-flex items-center justify-center px-5 py-3 rounded-full bg-shop-surface-lowest text-shop-on-surface border border-shop-outline-variant shop-label text-[14px]">
                Store locations
              </Link>
            </div>
          </div>
          <div className="col-span-7 aspect-video rounded overflow-hidden border border-shop-outline-variant bg-shop-surface-container">
            {current.image ? (
              <img src={current.image} alt={current.alt} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-shop-surface-low" />
            )}
          </div>
        </div>

        <div className="md:hidden relative aspect-[3/4] w-full">
          {current.image && <img src={current.image} alt={current.alt} className="w-full h-full object-cover" />}
          <div className="absolute inset-0 bg-gradient-to-t from-shop-inverse via-shop-inverse/40 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-gutter-xl pb-12 flex flex-col gap-gutter-sm">
            {current.kicker && (
              <span className="inline-flex self-start px-2.5 py-1 rounded-sm bg-shop-surface-variant text-shop-on-surface-variant font-mono text-[11px] uppercase">
                {current.kicker}
              </span>
            )}
            <h1 className="shop-display text-shop-on-inverse text-balance">{current.title}</h1>
            <p className="text-[14px] leading-5 text-shop-on-inverse">{current.body}</p>
            <BannerCta href={current.href} className="self-start inline-flex items-center px-5 py-2.5 rounded-full bg-shop-primary text-shop-on-primary shop-label text-[14px]">
              {current.cta}
            </BannerCta>
          </div>
        </div>

        <div className="px-gutter-md md:px-0 mt-gutter-lg md:pt-gutter-md md:border-t md:border-shop-outline-variant flex items-center justify-between pb-gutter-md md:pb-0">
          <div className="flex items-center gap-2" role="tablist" aria-label="Banner slides">
            {slides.map((item, index) => (
              <button
                key={item.id || item.title}
                type="button"
                aria-label={`Slide ${index + 1}`}
                onClick={() => showSlide(index)}
                className={index === slide ? 'w-6 h-1.5 rounded-full bg-shop-primary' : 'w-2.5 h-1.5 rounded-full bg-shop-outline-variant'}
              />
            ))}
          </div>
          <div className="flex items-center gap-gutter-sm">
            <button type="button" aria-label="Previous slide" onClick={() => showSlide(slide - 1)} className="w-9 h-9 rounded-full bg-shop-surface-lowest text-shop-on-surface border border-shop-outline-variant flex items-center justify-center">
              <span className="material-symbols-outlined">chevron_left</span>
            </button>
            <button type="button" aria-label="Next slide" onClick={() => showSlide(slide + 1)} className="w-9 h-9 rounded-full bg-shop-surface-lowest text-shop-on-surface border border-shop-outline-variant flex items-center justify-center">
              <span className="material-symbols-outlined">chevron_right</span>
            </button>
          </div>
        </div>
      </section>
      )}

      <section id="featured" className="flex flex-col gap-gutter-lg scroll-mt-24">
        <div className="flex items-baseline justify-between gap-gutter-md">
          <h2 className="shop-headline text-shop-on-surface">Best Sellers</h2>
          <Link to="/shop" className="shop-label text-[14px] text-shop-primary hover:underline">View all gear</Link>
        </div>
        {isLoading && <p className="text-shop-on-surface-variant">Loading the floor…</p>}
        <div className="hidden md:grid grid-cols-4 gap-gutter-lg items-stretch">
          {products.slice(0, 4).map((product) => (
            <ShopProductCard key={product.id} product={product} />
          ))}
        </div>
        <div className="md:hidden flex gap-gutter-md overflow-x-auto pb-gutter-xs">
          {products.slice(0, 6).map((product) => (
            <ShopProductCard key={product.id} product={product} className="w-44 shrink-0" />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-gutter-lg">
        <h2 className="shop-headline text-shop-on-surface">Shop by Category</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-gutter-md md:gap-gutter-lg items-stretch">
          {categories.map((category) => (
            <Link
              key={category.name}
              to={`/shop?category=${encodeURIComponent(category.name)}`}
              className="h-full bg-shop-surface-low border border-shop-outline-variant rounded p-gutter-lg flex flex-col justify-between gap-gutter-md hover:border-shop-primary"
            >
              <header className="flex flex-col gap-1">
                <h3 className="shop-title text-[18px] leading-6 text-shop-on-surface">{category.name}</h3>
                <p className="font-mono text-[11px] text-shop-on-surface-variant">{category.count} items</p>
              </header>
              <div className="flex items-center justify-between pt-gutter-sm">
                <span className="shop-label text-[12px] text-shop-primary">Explore</span>
                <span className="material-symbols-outlined text-shop-primary">arrow_forward</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

    </main>
  );
}
