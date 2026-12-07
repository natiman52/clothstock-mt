import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { pos } from '../api/pos';
import { useSyncStatus } from './useSyncStatus';

const DIRECT_SALE_KEY = 'clothpos.directSaleMode';

function readDirectSaleMode() {
  try {
    const raw = localStorage.getItem(DIRECT_SALE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export default function usePosState({ setError, setNotice }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [settings, setSettings] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [discounts, setDiscounts] = useState([]);
  const [cart, setCart] = useState(null);
  const [sales, setSales] = useState([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [completedSale, setCompletedSale] = useState(null);
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [directSaleMode, setDirectSaleModeState] = useState(readDirectSaleMode);
  const [scanToast, setScanToast] = useState(null);
  const scanRef = useRef(null);
  const searchTimer = useRef(null);
  const scanBusyRef = useRef(false);
  const scanPendingRef = useRef(null);
  const directSaleRef = useRef(directSaleMode);

  useEffect(() => {
    directSaleRef.current = directSaleMode;
  }, [directSaleMode]);

  const setDirectSaleMode = useCallback((next) => {
    const value = Boolean(next);
    setDirectSaleModeState(value);
    try {
      localStorage.setItem(DIRECT_SALE_KEY, value ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, []);

  const run = useCallback(async (command, args) => {
    try {
      return await pos(command, args);
    } catch (error) {
      setError(error?.message || String(error));
      throw error;
    }
  }, [setError]);

  const refresh = useCallback(async () => {
    const [nextSettings, nextCart, nextCatalog, nextSales, nextDiscounts] = await Promise.all([
      pos('get_settings'),
      pos('get_cart'),
      pos('search_catalog', { query: '' }),
      pos('list_sales'),
      pos('list_discounts'),
    ]);
    setSettings(nextSettings);
    setCart(nextCart);
    setCatalog(nextCatalog);
    setSales(nextSales);
    setDiscounts(nextDiscounts);
  }, []);

  const handleServerEvents = useCallback(() => refresh(), [refresh]);
  const { syncStatus, refreshSyncStatus } = useSyncStatus(handleServerEvents);

  const syncNow = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const result = await run('sync_now');
      await Promise.all([refresh(), refreshSyncStatus()]);
      if (result.errors?.length) {
        setError(result.errors.join(' '));
      } else if (result.skippedNotices?.length) {
        setNotice(
          `Synced — pulled ${result.pulled}, pushed ${result.pushed}. Skipped: ${result.skippedNotices.join(' | ')}`,
        );
      } else {
        setNotice(`Synced — pulled ${result.pulled}, pushed ${result.pushed}.`);
      }
      return result;
    } finally {
      setBusy(false);
    }
  }, [refresh, refreshSyncStatus, run, setError, setNotice]);

  const saveSettings = useCallback(async (payload) => {
    setError('');
    const next = await run('save_settings', payload);
    setSettings(next);
    setNotice('Terminal settings saved.');
  }, [run, setError, setNotice]);

  const exportSyncStatus = useCallback(async () => {
    setError('');
    const result = await run('export_sync_status');
    if (result?.cancelled) {
      setNotice('Export cancelled.');
    } else if (result?.saved) {
      setNotice(`Store export saved to ${result.path}.`);
    }
    return result;
  }, [run, setError, setNotice]);

  const importServerEvents = useCallback(async (serverEventsJson) => {
    setError('');
    const result = await run('import_server_events', { serverEventsJson });
    await Promise.all([refresh(), refreshSyncStatus()]);
    setNotice(result);
    return result;
  }, [refresh, refreshSyncStatus, run, setError, setNotice]);

  const loginServer = useCallback(async ({ username, password }) => {
    setError('');
    const next = await run('login_server', { username, password });
    setSettings(next);
    setNotice(`Signed in to ClothStock as ${username}.`);
    return next;
  }, [run, setError, setNotice]);

  const logoutServer = useCallback(async () => {
    setError('');
    const next = await run('logout_server');
    setSettings(next);
    setNotice('Signed out. Enroll again to bind this terminal to a store.');
    navigate('/onboarding', { replace: true });
    return next;
  }, [navigate, run, setError, setNotice]);

  const confirmCheckout = useCallback(async (payload) => {
    setBusy(true);
    setError('');
    try {
      const sale = await run('checkout', payload);
      setCompletedSale(sale);
      await refresh();
    } finally {
      setBusy(false);
    }
  }, [refresh, run, setError]);

  const startCheckout = useCallback(() => {
    setError('');
    setCompletedSale(null);
    setCheckoutOpen(true);
  }, [setError]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const status = await pos('is_initialized');
        if (!status.initialized) {
          navigate('/onboarding', { replace: true });
          return;
        }
        await refresh();
      } catch (error) {
        if (active) setError(error?.message || 'Failed to start the POS database.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [navigate, refresh, setError]);

  useEffect(() => {
    if (location.pathname.endsWith('/checkout')) scanRef.current?.focus();
  }, [location.pathname]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter((variant) =>
      [variant.sku, variant.barcode, variant.productName, variant.styleCode, variant.size, variant.color]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [catalog, query]);

  const processBarcode = useCallback(async (raw, { fromForm = false } = {}) => {
    const value = String(raw || '').trim();
    if (!value) return;
    setQuery('');
    if (scanBusyRef.current) {
      scanPendingRef.current = { value, fromForm };
      return;
    }
    scanBusyRef.current = true;
    try {
      if (directSaleRef.current) {
        try {
          const sale = await pos('quick_sale', { query: value });
          await refresh();
          const sku = sale?.items?.[0]?.sku || value;
          setScanToast({
            tone: 'ok',
            text: `Sold ${sku} · ${sale.receiptNumber}`,
          });
        } catch (error) {
          setScanToast({
            tone: 'error',
            text: error?.message || `No SKU or barcode matched “${value}”.`,
          });
        }
        return;
      }
      try {
        const match = await pos('lookup_variant', { query: value });
        if (match) {
          const next = await pos('cart_add', { variantId: match.id, quantity: 1 });
          setCart(next);
          setScanToast({ tone: 'ok', text: `Added ${match.sku}` });
          return;
        }
        if (fromForm) {
          const results = await pos('search_catalog', { query: value });
          setCatalog(results);
        }
        setScanToast({
          tone: 'error',
          text: `No SKU or barcode matched “${value}”.`,
        });
      } catch (error) {
        setScanToast({
          tone: 'error',
          text: error?.message || String(error),
        });
      }
    } finally {
      scanBusyRef.current = false;
      const pending = scanPendingRef.current;
      scanPendingRef.current = null;
      if (pending?.value) {
        processBarcode(pending.value, { fromForm: pending.fromForm });
      }
    }
  }, [refresh]);

  async function handleScan(event) {
    event.preventDefault();
    const value = query.trim();
    if (!value) return;
    await processBarcode(value, { fromForm: true });
    setQuery('');
  }

  async function addVariant(variant) {
    setError('');
    setNotice('');
    const next = await run('cart_add', { variantId: variant.id, quantity: variant.quantity || 1 });
    setCart(next);
    setNotice(`Added ${variant.sku}`);
  }

  async function updateQty(variantId, quantity) {
    setError('');
    const next = await run('cart_update_qty', { variantId, quantity });
    setCart(next);
  }

  async function removeLine(variantId) {
    setCart(await run('cart_remove', { variantId }));
  }

  async function clearCart() {
    setCart(await run('cart_clear'));
  }

  async function applyDiscount(discountId) {
    setError('');
    const next = await run('cart_apply_discount', { discountId: discountId || null });
    setCart(next);
    return next;
  }

  async function createAdhocDiscount(payload) {
    setError('');
    const next = await run('cart_create_adhoc_discount', payload);
    setCart(next);
    const nextDiscounts = await pos('list_discounts');
    setDiscounts(nextDiscounts);
    setNotice(`Applied ad-hoc discount: ${payload.name}`);
    return next;
  }

  async function recordCreditPayment(payload) {
    setError('');
    const updatedSale = await run('record_credit_payment', payload);
    await refresh();
    setNotice(`Credit payment recorded for ${updatedSale.receiptNumber}.`);
    return updatedSale;
  }

  async function handleSearchChange(value) {
    setQuery(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(async () => {
      try {
        const results = await pos('search_catalog', { query: value.trim() });
        setCatalog(results);
      } catch (error) {
        setError(error?.message || String(error));
      }
    }, 250);
  }

  const products = useMemo(() => {
    const byId = new Map();
    for (const variant of filtered) {
      if (!variant.productId) continue;
      if (Number(variant.quantityOnHand) <= 0) continue;
      if (!byId.has(variant.productId)) {
        byId.set(variant.productId, {
          id: variant.productId,
          name: variant.productName,
          styleCode: variant.styleCode,
          categoryName: variant.categoryName,
          variants: [],
        });
      }
      byId.get(variant.productId).variants.push(variant);
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [filtered]);

  useEffect(() => {
    if (selectedProductId && !products.some((product) => product.id === selectedProductId)) {
      setSelectedProductId(null);
    }
  }, [products, selectedProductId]);

  const selectedProduct = useMemo(
    () => products.find((product) => product.id === selectedProductId) || null,
    [products, selectedProductId],
  );

  return {
    settings,
    cart,
    discounts,
    sales,
    query,
    loading,
    busy,
    checkoutOpen,
    completedSale,
    scanRef,
    filtered,
    products,
    selectedProduct,
    selectedProductId,
    setSelectedProductId,
    syncStatus,
    setCheckoutOpen,
    setCompletedSale,
    directSaleMode,
    setDirectSaleMode,
    scanToast,
    setScanToast,
    onQuery: handleSearchChange,
    onScan: handleScan,
    onBarcodeScan: processBarcode,
    onAdd: addVariant,
    onQty: updateQty,
    onRemove: removeLine,
    onClear: clearCart,
    onApplyDiscount: applyDiscount,
    onCreateAdhocDiscount: createAdhocDiscount,
    onRecordCreditPayment: recordCreditPayment,
    onSaveSettings: saveSettings,
    onSync: syncNow,
    onExportSyncStatus: exportSyncStatus,
    onImportServerEvents: importServerEvents,
    onLoginServer: loginServer,
    onLogoutServer: logoutServer,
    onStartCheckout: startCheckout,
    onConfirmCheckout: confirmCheckout,
  };
}
