import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { adminPath } from '../../admin/paths';
import LanguageSwitcher from '../../components/LanguageSwitcher';

function navClass(isActive) {
  return `shop-label text-[14px] leading-[18px] ${isActive ? 'text-shop-primary' : 'text-shop-on-surface-variant hover:text-shop-on-surface'}`;
}

const links = [
  { to: '/', labelKey: 'shop.nav.home', end: true },
  { to: '/#featured', labelKey: 'shop.nav.featured' },
  { to: '/shop', labelKey: 'shop.nav.shop', end: true },
  { to: '#about', labelKey: 'shop.nav.about' },
];

export default function ShopLayout() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState(params.get('q') || '');

  useEffect(() => {
    if (!location.hash) return;
    const node = document.getElementById(location.hash.slice(1));
    if (node) node.scrollIntoView({ behavior: 'smooth' });
  }, [location.pathname, location.hash]);

  return (
    <div className="shop-root min-h-screen flex flex-col bg-shop-surface text-shop-on-surface">
      <header className="sticky top-0 z-30 bg-shop-surface border-b border-shop-outline-variant">
        <div className="max-w-6xl mx-auto px-page-margin md:px-gutter-xl py-gutter-md md:py-gutter-lg flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md">
            <button
              type="button"
              aria-label={t('shop.openMenu')}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded bg-shop-surface-lowest text-shop-on-surface border border-shop-outline-variant"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span className="material-symbols-outlined text-[18px]">{menuOpen ? 'close' : 'menu'}</span>
            </button>
            <Link to="/" className="font-headline text-[24px] leading-7 tracking-tight text-shop-on-surface">
              Shutabug
            </Link>
          </div>
          <nav aria-label="Primary" className="hidden md:flex items-center gap-gutter-xl">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) => {
                  if (link.to === '/#featured') {
                    return navClass(location.pathname === '/' && location.hash === '#featured');
                  }
                  if (link.to === '#about') {
                    return navClass(location.hash === '#about');
                  }
                  return navClass(isActive && !location.hash);
                }}
              >
                {t(link.labelKey)}
              </NavLink>
            ))}
          </nav>
          <form
            className="hidden md:flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const next = new URLSearchParams();
              if (query.trim()) next.set('q', query.trim());
              navigate(`/shop${next.toString() ? `?${next}` : ''}`);
            }}
          >
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('shop.searchPlaceholder')}
              className="w-52 h-10 px-3 rounded bg-shop-surface-lowest border border-shop-outline-variant text-[13px]"
            />
            <button type="submit" className="inline-flex items-center justify-center w-10 h-10 rounded bg-shop-surface-lowest text-shop-on-surface border border-shop-outline-variant hover:bg-shop-surface-low" aria-label={t('shop.search')}>
              <span className="material-symbols-outlined text-[18px]">search</span>
            </button>
          </form>
          <LanguageSwitcher />
          <button
            type="button"
            aria-label={t('shop.search')}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded bg-shop-surface-lowest text-shop-on-surface border border-shop-outline-variant"
            onClick={() => setSearchOpen((open) => !open)}
          >
            <span className="material-symbols-outlined text-[18px]">search</span>
          </button>
        </div>
        {searchOpen && (
          <form
            className="md:hidden border-t border-shop-outline-variant px-page-margin py-gutter-md flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const next = new URLSearchParams();
              if (query.trim()) next.set('q', query.trim());
              setSearchOpen(false);
              navigate(`/shop${next.toString() ? `?${next}` : ''}`);
            }}
          >
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('shop.searchPlaceholder')}
              className="flex-1 h-10 px-3 rounded bg-shop-surface-lowest border border-shop-outline-variant text-[13px]"
            />
            <button type="submit" className="h-10 px-4 rounded bg-shop-primary text-shop-on-primary shop-label text-[12px]">{t('shop.go')}</button>
          </form>
        )}
        {menuOpen && (
          <nav className="md:hidden border-t border-shop-outline-variant px-page-margin py-gutter-md flex flex-col gap-3">
            {links.map((link) => (
              link.to.startsWith('#') ? (
                <a key={link.to} href={link.to} onClick={() => setMenuOpen(false)} className="shop-label text-[14px]">
                  {t(link.labelKey)}
                </a>
              ) : (
                <Link key={link.to} to={link.to} onClick={() => setMenuOpen(false)} className="shop-label text-[14px]">
                  {t(link.labelKey)}
                </Link>
              )
            ))}
          </nav>
        )}
      </header>
      <Outlet />
      <footer id="about" className="bg-shop-inverse text-shop-on-inverse border-t border-shop-outline-variant mt-auto scroll-mt-20">
        <div className="max-w-6xl mx-auto px-page-margin md:px-gutter-xl py-section flex flex-col gap-gutter-xl">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-xl">
            <section className="md:col-span-5">
              <h2 className="shop-title text-[15px] mb-gutter-sm">{t('shop.aboutTitle')}</h2>
              <p className="text-[14px] leading-5 text-shop-on-inverse/80">
                {t('shop.aboutBody')}
              </p>
            </section>
            <section className="md:col-span-4">
              <h2 className="shop-title text-[15px] mb-gutter-sm">{t('shop.contactTitle')}</h2>
              <div className="flex flex-col gap-1 text-[14px] leading-5 text-shop-on-inverse/80">
                <a href="mailto:support@shutabug.com" className="hover:underline">support@shutabug.com</a>
                <span>{t('shop.hours')}</span>
                <span>418 NW 11th Ave, Portland, OR 97209</span>
              </div>
            </section>
            <section className="md:col-span-3">
              <h2 className="shop-title text-[15px] mb-gutter-sm">{t('shop.careTitle')}</h2>
              <div className="flex flex-col gap-1.5">
                <Link to="/shop" className="shop-label text-[12px] text-shop-on-inverse/80 hover:underline">{t('shop.shopAll')}</Link>
                <Link to="/policies" className="shop-label text-[12px] text-shop-on-inverse/80 hover:underline">{t('shop.shipping')}</Link>
              </div>
            </section>
          </div>
          <div className="border-t border-shop-outline/30 pt-gutter-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-shop-on-inverse/70">{t('shop.copyright')}</span>
            <Link to={adminPath()} className="shop-label text-[12px] text-shop-on-inverse hover:underline">
              {t('shop.dashboard')}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
