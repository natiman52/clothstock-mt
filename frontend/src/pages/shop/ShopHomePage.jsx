import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import apiClient from '../../api/client';
import { mediaUrl, productCoverUrl } from '../../utils/mediaUrl';
import ShopProductCard from './ShopProductCard';
import { HERO_SLIDES, formatShopPrice, productOptions, shopHeaders } from './content';
import HeroCopy from './hero/HeroCopy';
import HeroImageStage from './hero/HeroImageStage';
import WaterDropIntro from './hero/WaterDropIntro';
import { imageForColor, pickFeaturedProduct, variantForColor } from './hero/heroMedia';
import {
  clearIntroSeen,
  introShouldPlay,
  prefersReducedMotion,
  webglAvailable,
  writeIntroSeen,
} from './hero/heroSupport';

export default function ShopHomePage() {
  const [slide, setSlide] = useState(0);
  const [visual, setVisual] = useState({ type: 'auto' });
  const [introEpoch, setIntroEpoch] = useState(0);
  const [playIntroOnLoad] = useState(introShouldPlay);
  const [introPlay, setIntroPlay] = useState(introShouldPlay);
  const [introDone, setIntroDone] = useState(() => !introShouldPlay());
  const [revealing, setRevealing] = useState(false);
  const [glReady] = useState(webglAvailable);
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
  const featured = useMemo(() => pickFeaturedProduct(products), [products]);
  const colors = useMemo(() => (featured ? productOptions(featured, 'color') : []), [featured]);
  const current = slides[slide] || slides[0];
  const color = visual.type === 'color' && colors.includes(visual.color) ? visual.color : '';
  const mode = visual.type === 'color' && !color ? 'auto' : visual.type;

  const stage = useMemo(() => {
    if (mode === 'color' && featured) {
      return {
        image: imageForColor(featured, color),
        alt: `${featured.name} in ${color}`,
      };
    }
    if (mode === 'banner') {
      return {
        image: current?.image || productCoverUrl(featured),
        alt: current?.alt || featured?.name || '',
      };
    }
    return {
      image: productCoverUrl(featured) || current?.image || '',
      alt: featured?.name || current?.alt || '',
    };
  }, [mode, color, featured, current]);

  const selectedVariant = color && featured ? variantForColor(featured, color) : null;
  const price = formatShopPrice(selectedVariant?.price ?? 0);
  let cta = { href: current?.href || '/shop', label: current?.cta || 'Browse store stock' };
  if (current && mode === 'color' && featured) {
    cta = { href: `/shop/${featured.id}`, label: `Shop ${color}` };
  } else if (current && mode !== 'banner' && featured) {
    cta = { href: `/shop/${featured.id}`, label: 'Shop this style' };
  }

  const reveal = introDone || revealing;
  const instant = !playIntroOnLoad && introEpoch === 0;
  const motionReady = glReady && !prefersReducedMotion();

  const showSlide = (index) => {
    if (!slides.length) return;
    setVisual({ type: 'banner' });
    setSlide((index + slides.length) % slides.length);
  };
  const finishIntro = () => {
    writeIntroSeen();
    setRevealing(true);
    setIntroPlay(false);
    setIntroDone(true);
  };
  const replayIntro = () => {
    if (!webglAvailable() || prefersReducedMotion()) return;
    clearIntroSeen();
    setRevealing(false);
    setIntroDone(false);
    setIntroEpoch((value) => value + 1);
    setIntroPlay(true);
  };

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-page-margin md:px-gutter-xl py-gutter-lg md:py-section flex flex-col gap-section">
      {current && (
      <section aria-label="Featured store highlights" className="relative bg-shop-surface-low border border-shop-outline-variant rounded overflow-hidden md:p-gutter-xl md:grid md:grid-cols-12 md:gap-gutter-xl md:items-center">
        <div className="relative aspect-[3/4] md:aspect-video md:col-span-7 md:col-start-6 overflow-hidden md:rounded md:border md:border-shop-outline-variant bg-shop-surface-container">
          <HeroImageStage
            image={stage.image}
            alt={stage.alt}
            reveal={reveal}
            instant={instant}
          />
          <div className="md:hidden pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-shop-inverse via-shop-inverse/40 to-transparent" />
          <div className="md:hidden absolute inset-x-0 bottom-0 z-20 p-gutter-xl pb-12">
            <HeroCopy
              editorial={current}
              featuredName={featured?.name}
              colors={colors}
              color={color}
              onSelectColor={(value) => setVisual({ type: 'color', color: value })}
              cta={cta}
              price={price}
              tone="inverse"
            />
          </div>
        </div>

        <div className="hidden md:flex md:col-span-5 md:col-start-1 md:row-start-1 flex-col items-start">
          <HeroCopy
            editorial={current}
            featuredName={featured?.name}
            colors={colors}
            color={color}
            onSelectColor={(value) => setVisual({ type: 'color', color: value })}
            cta={cta}
            price={price}
          />
        </div>

        <div className="px-gutter-md md:px-0 mt-gutter-lg md:pt-gutter-md md:border-t md:border-shop-outline-variant flex items-center justify-between pb-gutter-md md:pb-0 md:col-span-12">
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
            {motionReady && introDone && !introPlay && (
              <button
                type="button"
                onClick={replayIntro}
                className="h-9 px-3 rounded-full bg-shop-surface-lowest text-shop-on-surface border border-shop-outline-variant shop-label text-[12px]"
              >
                Replay intro
              </button>
            )}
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

      {current && introPlay && motionReady && (
        <WaterDropIntro key={introEpoch} onReveal={() => setRevealing(true)} onDone={finishIntro} />
      )}

      <section id="featured" className="flex flex-col gap-gutter-lg scroll-mt-24">
        <div className="flex items-baseline justify-between gap-gutter-md">
          <h2 className="shop-headline text-shop-on-surface">Best Sellers</h2>
          <Link to="/shop" className="shop-label text-[14px] text-shop-primary hover:underline">View all gear</Link>
        </div>
        {isLoading && <p className="text-shop-on-surface-variant">Loading the floor…</p>}
        <div className="hidden md:grid grid-cols-12 gap-gutter-lg items-start">
          {products.slice(0, 4).map((product, index) => {
            const placement = [
              'col-span-7',
              'col-span-5 mt-16',
              'col-span-4 -mt-10',
              'col-span-8',
            ][index];
            return <ShopProductCard key={product.id} product={product} className={placement} />;
          })}
        </div>
        <div className="md:hidden grid grid-cols-12 gap-gutter-md">
          {products[0] && <ShopProductCard product={products[0]} className="col-span-12" />}
          {products[1] && <ShopProductCard product={products[1]} className="col-span-7" />}
          {products[2] && <ShopProductCard product={products[2]} className="col-span-5" />}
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
