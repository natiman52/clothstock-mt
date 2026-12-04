import { Link } from 'react-router-dom';

export default function ShopNotFoundPage() {
  return (
    <div className="shop-root min-h-screen flex flex-col bg-shop-surface text-shop-on-surface">
      <header className="sticky top-0 z-30 bg-shop-surface border-b border-shop-outline-variant">
        <div className="max-w-6xl mx-auto px-gutter-xl py-gutter-lg">
          <Link to="/" className="font-headline text-[24px] tracking-tight">Shutabug</Link>
        </div>
      </header>
      <main className="flex-1 max-w-2xl w-full mx-auto px-gutter-xl py-section flex flex-col justify-center gap-gutter-xl">
        <section className="bg-shop-surface-low border border-shop-outline-variant rounded p-section flex flex-col items-start gap-gutter-lg">
          <div className="flex items-center gap-gutter-sm">
            <span className="material-symbols-outlined text-[24px] text-shop-primary">coffee</span>
            <span className="px-2.5 py-0.5 rounded-sm bg-shop-surface-variant font-mono text-[11px] text-shop-on-surface-variant uppercase">ERR 404 · PAGE NOT FOUND</span>
          </div>
          <h1 className="shop-display text-shop-on-surface text-balance">This shelf is empty.</h1>
          <p className="text-[16px] leading-6 text-shop-on-surface-variant">
            The item or page you requested has moved or sold out. Return to the storefront or browse our current collections.
          </p>
          <div className="pt-gutter-sm flex items-center gap-gutter-md">
            <Link to="/" className="inline-flex items-center px-5 py-3 rounded-full bg-shop-primary text-shop-on-primary shop-label text-[14px]">
              Back to home
            </Link>
            <Link to="/shop" className="inline-flex items-center px-5 py-3 rounded-full bg-shop-surface-lowest border border-shop-outline-variant shop-label text-[14px]">
              Browse catalog
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
