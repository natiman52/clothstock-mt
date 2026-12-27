import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import LanguageSwitcher from '../components/LanguageSwitcher';
import { useAuth, useStore } from '../context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../api/client';

export function DashboardPage() {
  const { t } = useTranslation();
  const { user, isOwner, logout } = useAuth();
  const { activeStore, setActiveStore, storesList } = useStore();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);
  
  // Quick count lookups for badges in the navigation
  const { data: productsData } = useQuery({
    queryKey: ['products'],
    queryFn: () => apiClient.get('/api/products/').catch(() => null),
  });

  const productsCount = productsData?.count || (Array.isArray(productsData) ? productsData.length : 1420);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await queryClient.invalidateQueries();
    setTimeout(() => {
      setIsRefreshing(false);
    }, 600);
  };

  const navItems = [
    {
      to: '/backend',
      label: t('nav.analytics'),
      short: t('nav.analyticsShort'),
      icon: 'dashboard',
      badge: null,
      isActive: location.pathname === '/backend' || location.pathname === '/backend/analytics',
    },
    {
      to: '/backend/inventory',
      label: t('nav.inventory'),
      short: t('nav.inventoryShort'),
      icon: 'warehouse',
      badge: (
        <span className="font-label-sm text-[10px] bg-primary text-on-primary px-1.5 py-0.5 rounded font-mono font-bold">
          {t('nav.adjust')}
        </span>
      ),
      isActive: location.pathname === '/backend/inventory',
    },
    {
      to: '/backend/catalog',
      label: t('nav.catalog'),
      short: t('nav.catalogShort'),
      icon: 'inventory_2',
      badge: (
        <span className="font-label-sm text-[10px] bg-surface-container text-on-surface-variant px-1.5 py-0.5 rounded font-mono">
          {productsCount}
        </span>
      ),
      isActive: location.pathname.startsWith('/backend/catalog') || location.pathname.startsWith('/backend/variants'),
    },
    {
      to: '/backend/barcodes',
      label: t('nav.barcodes'),
      short: t('nav.barcodesShort'),
      icon: 'barcode_scanner',
      badge: null,
      isActive: location.pathname.startsWith('/backend/barcodes'),
    },
    {
      to: '/backend/banners',
      label: t('nav.banners'),
      short: t('nav.bannersShort'),
      icon: 'view_carousel',
      badge: null,
      isActive: location.pathname.startsWith('/backend/banners'),
    },
    {
      to: '/backend/categories',
      label: t('nav.categories'),
      short: t('nav.categoriesShort'),
      icon: 'category',
      badge: null,
      isActive: location.pathname.startsWith('/backend/categories'),
    },
    {
      to: '/backend/stores',
      label: t('nav.stores'),
      short: t('nav.storesShort'),
      icon: 'storefront',
      badge: null,
      isActive: location.pathname.startsWith('/backend/stores'),
    },
    {
      to: '/backend/staff',
      label: t('nav.staff'),
      short: t('nav.staffShort'),
      icon: 'manage_accounts',
      badge: (
        <span className="font-label-sm text-[10px] bg-secondary-fixed text-on-secondary-fixed px-1.5 py-0.5 rounded font-mono font-bold">
          RBAC
        </span>
      ),
      isActive: location.pathname.startsWith('/backend/staff'),
    },
    {
      to: '/backend/sales',
      label: t('nav.sales'),
      short: t('nav.salesShort'),
      icon: 'receipt_long',
      badge: null,
      isActive: location.pathname.startsWith('/backend/sales'),
    },
    {
      to: '/backend/customers',
      label: t('nav.customers'),
      short: t('nav.customersShort'),
      icon: 'account_balance_wallet',
      badge: null,
      isActive: location.pathname.startsWith('/backend/customers'),
    },
    {
      to: '/backend/discounts',
      label: t('nav.discounts'),
      short: t('nav.discountsShort'),
      icon: 'sell',
      badge: null,
      isActive: location.pathname.startsWith('/backend/discounts'),
    },
    {
      to: '/backend/ledger',
      label: t('nav.ledger'),
      short: t('nav.ledgerShort'),
      icon: 'table_chart',
      badge: <span className="w-2 h-2 rounded-full bg-error animate-pulse" />,
      isActive: location.pathname.startsWith('/backend/ledger'),
    },
    {
      to: '/backend/settings',
      label: t('nav.settings'),
      short: t('nav.settingsShort'),
      icon: 'settings',
      badge: null,
      isActive: location.pathname.startsWith('/backend/settings')
        || location.pathname.startsWith('/backend/sync')
        || location.pathname.startsWith('/backend/finance'),
    },
  ];

  return (
    <div className="bg-surface font-body-md text-body-md text-on-surface flex min-h-screen">
      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* DESKTOP SIDEBAR NAVIGATION (Visible on md and larger)             */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      <aside className="hidden md:flex flex-col justify-between fixed left-0 top-0 h-full w-64 bg-surface-container-lowest border-r border-outline-variant/30 z-50 select-none">
        <div className="flex flex-col min-h-0 flex-1">
          {/* Logo Header */}
          <div className="h-14 px-space-lg flex items-center justify-between border-b border-outline-variant/30 bg-surface-container-low">
            <div className="flex items-center gap-space-sm">
              <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center text-on-primary shadow-sm">
                <span className="material-symbols-outlined text-[18px]">hub</span>
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-headline-sm text-[15px] font-bold tracking-tight text-primary leading-tight">
                  ClothStock
                </span>
                <span className="font-label-sm text-[9px] text-outline uppercase tracking-wider font-semibold">
                  {t('admin.retailGrid')}
                </span>
              </div>
            </div>
            <span className="font-label-sm text-[10px] px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant border border-outline-variant/40 font-mono font-bold">
              {t('admin.edge')}
            </span>
          </div>

          {/* Navigation Items */}
          <div className="px-space-md py-space-sm overflow-y-auto min-h-0 flex-1">
            <div className="px-space-sm pb-space-xs">
              <NavLink
                to="/"
                className="mb-2 flex items-center justify-between px-space-sm py-2 rounded text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
              >
                <div className="flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-[18px]">storefront</span>
                  <span className="font-body-md text-body-md">{t('nav.shop')}</span>
                </div>
                <span className="font-label-sm text-[10px] bg-secondary-fixed text-on-secondary-fixed px-1.5 py-0.5 rounded font-mono font-bold">
                  {t('nav.public')}
                </span>
              </NavLink>
              <span className="font-label-sm text-label-sm text-outline uppercase tracking-wider font-semibold">
                {t('nav.workspaces')}
              </span>
            </div>
            <nav className="flex flex-col gap-1">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={`flex items-center justify-between px-space-sm py-2 rounded transition-all text-left ${
                    item.isActive
                      ? 'bg-primary text-on-primary font-semibold shadow-sm'
                      : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
                    <span className="font-body-md text-body-md">{item.label}</span>
                  </div>
                  {item.isActive && !item.badge && (
                    <span className="w-2 h-2 rounded-full bg-tertiary-fixed-dim" />
                  )}
                  {item.badge}
                </NavLink>
              ))}
            </nav>
          </div>
        </div>

        {/* User Profile & Sign Out Footer */}
        <div className="p-space-md border-t border-outline-variant/30 bg-surface-container-lowest flex flex-col gap-space-sm">
          <div className="flex items-center justify-between px-space-xs">
            <div className="flex items-center gap-2 min-w-0">
              <NavLink to={`/backend/staff/${user?.id}`} className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-on-primary font-label-md font-bold shrink-0">
                {user?.username ? user.username.slice(0, 2).toUpperCase() : 'DV'}
              </NavLink>
              <div className="flex flex-col min-w-0">
                <span className="font-headline-sm text-[13px] leading-tight text-on-surface truncate">
                  {user?.username || 'Devon Vance'}
                </span>
                <span className="font-label-sm text-[10px] text-outline uppercase font-mono">
                  {user?.status ? user.status.toUpperCase() : t('admin.rootAdmin')}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              title={t('nav.signOut')}
              className="p-1.5 text-on-surface-variant hover:text-error hover:bg-surface-container-low transition-colors rounded"
            >
              <span className="material-symbols-outlined text-[18px]">logout</span>
            </button>
          </div>
          <div className="flex items-center justify-between pt-space-xs border-t border-outline-variant/20 px-space-xs text-outline font-label-sm text-[9px] font-mono">
            <span>{t('admin.posNode')}</span>
            <span className="text-[#047857] font-semibold">{t('admin.cloudOnline')}</span>
          </div>
        </div>
      </aside>

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* MAIN CONTAINER (Fluid for Desktop & Mobile)                         */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-h-screen md:pl-64 w-full">
        {/* Top Operational Header */}
        <header className="fixed top-0 left-0 md:left-64 right-0 h-14 bg-surface-container-lowest/95 backdrop-blur-xl border-b border-outline-variant/30 z-40 px-3 sm:px-space-lg flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-space-lg min-w-0 flex-1">
            {/* Mobile Branding (Visible only on phone) */}
            <div className="flex items-center gap-1.5 md:hidden shrink-0">
              <div className="w-7 h-7 rounded bg-primary flex items-center justify-center text-on-primary">
                <span className="material-symbols-outlined text-[16px]">hub</span>
              </div>
            </div>

            {/* Store Location Selector */}
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="material-symbols-outlined text-on-surface-variant text-[18px] hidden sm:inline">
                {activeStore === 'storage' ? 'warehouse' : 'storefront'}
              </span>
              <div className="relative inline-flex items-center">
                <select
                  value={activeStore}
                  onChange={(e) => setActiveStore(e.target.value)}
                  className="bg-surface-container-low border border-outline-variant/40 rounded py-1 pl-2 pr-7 font-label-md text-label-md sm:text-body-md text-on-surface appearance-none focus:outline-none focus:border-secondary transition-colors cursor-pointer max-w-[200px] sm:max-w-none truncate font-medium"
                >
                  <option value="all">{t('nav.allLocations')}</option>
                  <option value="storage">{t('nav.centralStorage')}</option>
                  {storesList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
                <span className="material-symbols-outlined text-on-surface-variant text-[16px] absolute right-1.5 pointer-events-none">
                  expand_more
                </span>
              </div>
            </div>

            {/* Cloud Directory Badge (Desktop only) */}
            <div className="hidden lg:flex items-center gap-2 font-label-md text-label-md text-on-surface-variant border-l border-outline-variant/40 pl-space-md">
              <span className="material-symbols-outlined text-[16px] text-outline">cloud</span>
              <span>{t('admin.cloudSync')}</span>
            </div>
          </div>

          {/* Sync Telemetry & Actions */}
          <div className="flex items-center gap-2 sm:gap-space-md shrink-0">
            {/* Online Status Pill */}
            <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-surface-container-low border border-outline-variant/30">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10b981] opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#10b981]"></span>
              </span>
              <span className="font-label-sm text-[11px] font-medium text-on-surface hidden sm:inline">
                {t('nav.online')}
              </span>
              <span className="text-outline-variant font-label-sm hidden sm:inline">•</span>
              <span className="font-label-sm text-[10px] text-on-surface-variant font-mono">
                {t('admin.mutations', { count: 0 })}
              </span>
            </div>

            <LanguageSwitcher tone="admin" />

            {/* Quick Refresh Button */}
            <button
              type="button"
              onClick={handleRefresh}
              title={t('nav.refresh')}
              className="p-1.5 rounded hover:bg-surface-container hover:text-on-surface text-on-surface-variant transition-colors"
            >
              <span className={`material-symbols-outlined text-[18px] ${isRefreshing ? 'animate-spin' : ''}`}>
                sync
              </span>
            </button>

            {/* Mobile User Logout Button (Hidden on desktop) */}
            <button
              type="button"
              onClick={logout}
              title={t('nav.signOut')}
              className="md:hidden p-1.5 rounded text-on-surface-variant hover:text-error transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">logout</span>
            </button>
          </div>
        </header>

        {/* Top Sync Telemetry Scrim Ribbon */}
        <div className="mt-14 w-full bg-primary-container text-on-primary px-3 sm:px-space-lg py-1.5 flex items-center justify-between select-none">
          <div className="flex items-center gap-2 sm:gap-space-md font-label-sm text-[10px] sm:text-label-sm truncate">
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="w-2 h-2 rounded-full bg-tertiary-fixed"></span>
              <span className="font-semibold uppercase tracking-wider text-surface-tint">
                {t('admin.rbac')}
              </span>
            </div>
            <span className="text-on-primary-container hidden sm:inline">•</span>
            <span className="text-on-primary-container font-mono hidden sm:inline">
              {t('admin.centralPolicy')}
            </span>
            <span className="text-on-primary-container">•</span>
            <span className="text-tertiary-fixed font-mono font-medium truncate">
              {t('admin.edgeSqlite')}
            </span>
          </div>
          <div className="flex items-center gap-2 font-label-sm text-[10px] sm:text-label-sm text-on-primary-container shrink-0">
            <span className="font-mono hidden md:inline">{t('admin.fips')}</span>
            <span className="px-1.5 py-0.5 rounded bg-primary text-tertiary-fixed font-mono font-semibold text-[9px]">
              {t('admin.enclaveSecure')}
            </span>
          </div>
        </div>

        {/* ── Active Page Outlet ────────────────────────────────────────── */}
        <Outlet />
      </div>

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* MOBILE BOTTOM NAVIGATION BAR (Visible on < md screens)              */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 pb-safe bg-surface/95 backdrop-blur-xl border-t border-outline-variant/30 md:hidden">
        <div className="flex items-center justify-around h-16 px-space-xs max-w-md mx-auto">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={`flex flex-col items-center justify-center min-w-[64px] min-h-[44px] transition-colors ${
                item.isActive ? 'text-secondary font-semibold' : 'text-on-surface-variant'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
              <span className="font-label-sm text-[10px] mt-0.5">{item.short}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

export default DashboardPage;
