/**
 * /                   → Shutabug storefront home
 * /shop               → catalog
 * /shop/:productId    → product
 * /policies           → policies
 * /backend            → staff dashboard (protected)
 * /backend/login      → staff login
 */
import { Routes, Route, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import PublicRoute from './PublicRoute';
import OwnerRoute from './OwnerRoute';
import { adminPath } from '../admin/paths';

import LoginPage from '../pages/LoginPage';
import DashboardPage from '../pages/DashboardPage';
import AnalyticsPage from '../pages/AnalyticsPage';
import StaffPage from '../pages/StaffPage';
import CatalogPage from '../pages/CatalogPage';
import LedgerPage from '../pages/LedgerPage';
import ProductDetailPage from '../pages/ProductDetailPage';
import VariantDetailPage from '../pages/VariantDetailPage';
import UserDetailPage from '../pages/UserDetailPage';
import CategoriesPage from '../pages/CategoriesPage';
import StoresPage from '../pages/StoresPage';
import CreateProductPage from '../pages/CreateProductPage';
import InventoryAdjustPage from '../pages/InventoryAdjustPage';
import SalesPage from '../pages/SalesPage';
import SaleDetailPage from '../pages/SaleDetailPage';
import CustomersPage from '../pages/CustomersPage';
import DiscountsPage from '../pages/DiscountsPage';
import SettingsPage from '../pages/SettingsPage';
import BarcodesPage from '../pages/BarcodesPage';
import BannersPage from '../pages/BannersPage';
import ShopLayout from '../pages/shop/ShopLayout';
import ShopHomePage from '../pages/shop/ShopHomePage';
import ShopCatalogPage from '../pages/shop/ShopCatalogPage';
import ShopProductPage from '../pages/shop/ShopProductPage';
import ShopPolicyPage from '../pages/shop/ShopPolicyPage';
import ShopNotFoundPage from '../pages/shop/ShopNotFoundPage';

function NewVariantRedirect() {
  const [params] = useSearchParams();
  const product = params.get('product');
  return <Navigate to={product ? adminPath(`/catalog/${product}?addSku=1`) : adminPath('/catalog/new')} replace />;
}

function LegacyAdminRedirect() {
  const { pathname, search } = useLocation();
  return <Navigate to={`/backend${pathname}${search}`} replace />;
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<ShopLayout />}>
        <Route index element={<ShopHomePage />} />
        <Route path="shop" element={<ShopCatalogPage />} />
        <Route path="shop/:productId" element={<ShopProductPage />} />
        <Route path="policies" element={<ShopPolicyPage />} />
      </Route>

      <Route path="/login" element={<Navigate to={adminPath('/login')} replace />} />
      <Route element={<PublicRoute />}>
        <Route path="/backend/login" element={<LoginPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route path="/backend" element={<DashboardPage />}>
          <Route index element={<AnalyticsPage />} />
          <Route path="analytics" element={<Navigate to={adminPath()} replace />} />
          <Route path="staff" element={<StaffPage />} />
          <Route path="staff/:userId" element={<UserDetailPage />} />
          <Route path="catalog" element={<CatalogPage />} />
          <Route path="catalog/new" element={<CreateProductPage />} />
          <Route path="catalog/:productId" element={<ProductDetailPage />} />
          <Route path="barcodes" element={<BarcodesPage />} />
          <Route path="banners" element={<BannersPage />} />
          <Route path="variants/new" element={<NewVariantRedirect />} />
          <Route path="variants/:variantId" element={<VariantDetailPage />} />
          <Route path="categories" element={<CategoriesPage />} />
          <Route path="stores" element={<StoresPage />} />
          <Route path="inventory" element={<InventoryAdjustPage />} />
          <Route path="inventory/workflow" element={<Navigate to={adminPath('/catalog/new')} replace />} />
          <Route path="sales" element={<SalesPage />} />
          <Route path="sales/:saleId" element={<SaleDetailPage />} />
          <Route path="customers" element={<CustomersPage />} />
          <Route path="discounts" element={<DiscountsPage />} />
          <Route path="ledger" element={<LedgerPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route element={<OwnerRoute />}>
            <Route path="finance" element={<Navigate to={adminPath('/settings')} replace />} />
            <Route path="sync" element={<Navigate to={adminPath('/settings')} replace />} />
          </Route>
        </Route>
      </Route>

      <Route path="/catalog/*" element={<LegacyAdminRedirect />} />
      <Route path="/staff/*" element={<LegacyAdminRedirect />} />
      <Route path="/barcodes/*" element={<LegacyAdminRedirect />} />
      <Route path="/variants/*" element={<LegacyAdminRedirect />} />
      <Route path="/categories/*" element={<LegacyAdminRedirect />} />
      <Route path="/stores/*" element={<LegacyAdminRedirect />} />
      <Route path="/inventory/*" element={<LegacyAdminRedirect />} />
      <Route path="/sales/*" element={<LegacyAdminRedirect />} />
      <Route path="/customers/*" element={<LegacyAdminRedirect />} />
      <Route path="/discounts/*" element={<LegacyAdminRedirect />} />
      <Route path="/ledger/*" element={<LegacyAdminRedirect />} />
      <Route path="/settings/*" element={<LegacyAdminRedirect />} />
      <Route path="/analytics" element={<Navigate to={adminPath()} replace />} />
      <Route path="/finance" element={<Navigate to={adminPath('/settings')} replace />} />
      <Route path="/sync" element={<Navigate to={adminPath('/settings')} replace />} />

      <Route path="*" element={<ShopNotFoundPage />} />
    </Routes>
  );
}
