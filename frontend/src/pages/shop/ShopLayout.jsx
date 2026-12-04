import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { adminPath } from '../../admin/paths';

function navClass(isActive) {
  return `shop-label text-[14px] leading-[18px] ${isActive ? 'text-shop-primary' : 'text-shop-on-surface-variant hover:text-shop-on-surface'}`;
}

const links = [
  { to: '/', label: 'Home', end: true },
  { to: '/#featured', label: 'Featured' },
  { to: '/shop', label: 'Shop', end: true },
  { to: '#about', label: 'About us' },
];

export default function ShopLayout() {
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
              aria-label="Open menu"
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
                {link.label}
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
              placeholder="Search catalog"
              className="w-52 h-10 px-3 rounded bg-shop-surface-lowest border border-shop-outline-variant text-[13px]"
            />
            <button type="submit" className="inline-flex items-center justify-center w-10 h-10 rounded bg-shop-surface-lowest text-shop-on-surface border border-shop-outline-variant hover:bg-shop-surface-low" aria-label="Search store catalog">
              <span className="material-symbols-outlined text-[18px]">search</span>
            </button>
          </form>
          <button
            type="button"
            aria-label="Search store catalog"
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
              placeholder="Search catalog"
              className="flex-1 h-10 px-3 rounded bg-shop-surface-lowest border border-shop-outline-variant text-[13px]"
            />
            <button type="submit" className="h-10 px-4 rounded bg-shop-primary text-shop-on-primary shop-label text-[12px]">Go</button>
          </form>
        )}
        {menuOpen && (
          <nav className="md:hidden border-t border-shop-outline-variant px-page-margin py-gutter-md flex flex-col gap-3">
            {links.map((link) => (
              link.to.startsWith('#') ? (
                <a key={link.to} href={link.to} onClick={() => setMenuOpen(false)} className="shop-label text-[14px]">
                  {link.label}
                </a>
              ) : (
                <Link key={link.to} to={link.to} onClick={() => setMenuOpen(false)} className="shop-label text-[14px]">
                  {link.label}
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
              <h2 className="shop-title text-[15px] mb-gutter-sm">About Us</h2>
              <p className="text-[14px] leading-5 text-shop-on-inverse/80">
                Shutabug curates authentic Eritrean clay jebena sets, handwoven cotton netela textiles, mesob baskets, and small-batch berbere and highland buna.
              </p>
            </section>
            <section className="md:col-span-4">
              <h2 className="shop-title text-[15px] mb-gutter-sm">Contact Us</h2>
              <div className="flex flex-col gap-1 text-[14px] leading-5 text-shop-on-inverse/80">
                <a href="mailto:support@shutabug.com" className="hover:underline">support@shutabug.com</a>
                <span>Mon–Fri, 9am–6pm PST · +1 (503) 555-0194</span>
                <span>418 NW 11th Ave, Portland, OR 97209</span>
              </div>
            </section>
            <section className="md:col-span-3">
              <h2 className="shop-title text-[15px] mb-gutter-sm">Customer Care</h2>
              <div className="flex flex-col gap-1.5">
                <Link to="/shop" className="shop-label text-[12px] text-shop-on-inverse/80 hover:underline">Shop All Goods</Link>
                <Link to="/policies" className="shop-label text-[12px] text-shop-on-inverse/80 hover:underline">Shipping & Returns</Link>
              </div>
            </section>
          </div>
          <div className="border-t border-shop-outline/30 pt-gutter-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-shop-on-inverse/70">© 2026 Shutabug · Eritrean Artisan Goods</span>
            <Link to={adminPath()} className="shop-label text-[12px] text-shop-on-inverse hover:underline">
              Dashboard
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
