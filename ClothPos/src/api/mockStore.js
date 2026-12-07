/**
 * Browser-only stand-in so `npm run dev` can exercise the POS UI without Tauri.
 * Production terminals always use the Rust SQLite commands.
 */

const KEY = 'clothpos_mock_v2';

function money(n) {
  return (Math.round(n * 100) / 100).toFixed(2);
}

function seedCatalog() {
  return [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      productId: '11111111-1111-4111-8111-111111111111',
      productName: 'Overland Tech Tee',
      styleCode: 'OTT-1001',
      categoryName: 'Tops',
      sku: 'OTT-1001-BLK-M',
      barcode: '2000000000017',
      size: 'M',
      color: 'Black',
      price: '42.00',
      cost: '18.00',
      quantityOnHand: 12,
      isActive: true,
      barcodeSource: 'GENERATED',
      barcodeStatus: 'GENERATED',
    },
    {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      productId: '11111111-1111-4111-8111-111111111111',
      productName: 'Overland Tech Tee',
      styleCode: 'OTT-1001',
      categoryName: 'Tops',
      sku: 'OTT-1001-WHT-L',
      barcode: '2000000000024',
      size: 'L',
      color: 'White',
      price: '42.00',
      cost: '18.00',
      quantityOnHand: 8,
      isActive: true,
      barcodeSource: 'GENERATED',
      barcodeStatus: 'GENERATED',
    },
    {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      productId: '22222222-2222-4222-8222-222222222222',
      productName: 'Harbor Wool Coat',
      styleCode: 'HWC-2040',
      categoryName: 'Outerwear',
      sku: 'HWC-2040-NAV-S',
      barcode: '2000000000031',
      size: 'S',
      color: 'Navy',
      price: '189.00',
      cost: '90.00',
      quantityOnHand: 3,
      isActive: true,
      barcodeSource: 'GENERATED',
      barcodeStatus: 'GENERATED',
    },
    {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      productId: '22222222-2222-4222-8222-222222222222',
      productName: 'Harbor Wool Coat',
      styleCode: 'HWC-2040',
      categoryName: 'Outerwear',
      sku: 'HWC-2040-CAM-M',
      barcode: '2000000000048',
      size: 'M',
      color: 'Camel',
      price: '189.00',
      cost: '90.00',
      quantityOnHand: 0,
      isActive: true,
      barcodeSource: 'GENERATED',
      barcodeStatus: 'GENERATED',
    },
  ];
}

function emptyCart() {
  return {
    items: [],
    itemCount: 0,
    subtotal: '0.00',
    discountAmount: '0.00',
    taxRatePercent: '0',
    taxAmount: '0.00',
    totalAmount: '0.00',
    discountId: null,
    discountName: '',
    discountType: '',
    discountValue: '0.00',
    isDiscounted: false,
    appliedDiscount: null,
  };
}

function seedDiscounts() {
  return [
    {
      id: 'disc-vip-10',
      name: 'VIP Member 10%',
      discountType: 'PERCENT',
      value: '10.00',
      isActive: true,
      source: 'ADMIN',
      oneShot: false,
      createdByName: 'admin',
      customerName: '',
      customerPhone: '',
      variantIds: [],
    },
  ];
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.discounts)) parsed.discounts = seedDiscounts();
      if (!parsed.settings.taxRatePercent) parsed.settings.taxRatePercent = '0';
      if (!parsed.settings.qzPrinterName) parsed.settings.qzPrinterName = '';
      return parsed;
    }
  } catch {
    /* ignore */
  }
  return {
    settings: {
      apiUrl: 'http://localhost:8001',
      storeId: '',
      storeCode: '',
      storeName: '',
      username: '',
      cashierName: '',
      lastAppliedSeq: 0,
      hasToken: false,
      initialized: false,
      taxRatePercent: '0',
      qzPrinterName: '',
    },
    catalog: seedCatalog(),
    discounts: seedDiscounts(),
    activeDiscountId: '',
    cart: [],
    sales: [],
    pending: 0,
    logs: [],
  };
}

function save(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

function snapshot(state) {
  const items = state.cart.map((line) => {
    const variant = state.catalog.find((v) => v.id === line.variantId);
    const qty = line.quantity;
    const unit = Number(line.unitPrice);
    return {
      ...line,
      productName: variant?.productName || line.productName,
      sku: variant?.sku || line.sku,
      barcode: variant?.barcode,
      size: variant?.size || '',
      color: variant?.color || '',
      quantityOnHand: variant?.quantityOnHand ?? 0,
      lineTotal: money(unit * qty - Number(line.discountAmount || 0)),
    };
  });
  const subtotal = items.reduce((sum, line) => sum + Number(line.lineTotal), 0);
  const applied = (state.discounts || []).find(
    (d) => d.id === state.activeDiscountId && d.isActive,
  ) || null;
  let discountAmount = 0;
  if (applied) {
    const eligible = applied.variantIds?.length
      ? items
          .filter((l) => applied.variantIds.includes(l.variantId))
          .reduce((s, l) => s + Number(l.lineTotal), 0)
      : subtotal;
    const val = Number(applied.value || 0);
    if (applied.discountType === 'PERCENT') {
      discountAmount = Math.min(eligible, Number(money((eligible * Math.min(100, val)) / 100)));
    } else {
      discountAmount = Math.min(eligible, val);
    }
  }
  const taxRateStr = String(state.settings?.taxRatePercent || '0');
  const taxRate = Math.max(0, Number(taxRateStr || 0));
  const taxable = Math.max(0, subtotal - discountAmount);
  const taxAmount = Number(money((taxable * taxRate) / 100));
  const totalAmount = taxable + taxAmount;
  return {
    items,
    itemCount: items.reduce((sum, line) => sum + line.quantity, 0),
    subtotal: money(subtotal),
    discountAmount: money(discountAmount),
    taxRatePercent: taxRateStr,
    taxAmount: money(taxAmount),
    totalAmount: money(totalAmount),
    discountId: applied?.id || null,
    discountName: applied?.name || '',
    discountType: applied?.discountType || '',
    discountValue: applied?.value || '0.00',
    isDiscounted: discountAmount > 0 || Boolean(applied),
    appliedDiscount: applied,
  };
}

function findVariant(state, query) {
  const q = String(query || '').trim();
  if (!q) return null;
  return (
    state.catalog.find((v) => v.barcode === q || v.sku.toLowerCase() === q.toLowerCase()) || null
  );
}

function performCheckout(state, args = {}) {
  const cart = snapshot(state);
  if (!cart.items.length) throw new Error('Cart is empty. Scan or add a SKU before checkout.');
  const method = String(args.paymentMethod || 'CASH').toUpperCase();
  const total = Number(cart.totalAmount);
  let paid = args.amountPaid !== undefined && args.amountPaid !== null && String(args.amountPaid).trim() !== ''
    ? Math.max(0, Number(args.amountPaid))
    : (method === 'CREDIT' ? 0 : total);
  if (paid > total) paid = total;
  const onCredit = Number(money(Math.max(0, total - paid)));
  const phone = String(args.customerPhone || '').trim();
  if (onCredit > 0.001 && !phone) {
    throw new Error('A customer phone number is required for credit sales.');
  }
  const tendered = args.amountTendered !== undefined && String(args.amountTendered).trim() !== ''
    ? Number(args.amountTendered)
    : paid;
  if (method === 'CASH' && tendered + 0.001 < paid) {
    throw new Error(`Payment failed: tendered ${money(tendered)} is less than amount due ${money(paid)}.`);
  }
  for (const line of cart.items) {
    const variant = state.catalog.find((v) => v.id === line.variantId);
    if (!variant || line.quantity > variant.quantityOnHand) {
      throw new Error(`Out of stock at checkout: ${line.sku}.`);
    }
    variant.quantityOnHand -= line.quantity;
  }
  if (cart.appliedDiscount?.oneShot) {
    const d = state.discounts.find((item) => item.id === cart.appliedDiscount.id);
    if (d) d.isActive = false;
  }
  const sale = {
    id: crypto.randomUUID(),
    receiptNumber: `POS-${Date.now()}`,
    soldAt: new Date().toISOString(),
    paymentMethod: method,
    status: 'COMPLETED',
    subtotal: cart.subtotal,
    discountId: cart.discountId,
    discountName: cart.discountName,
    discountType: cart.discountType,
    discountValue: cart.discountValue,
    discountAmount: cart.discountAmount,
    taxRatePercent: cart.taxRatePercent,
    taxAmount: cart.taxAmount,
    totalAmount: cart.totalAmount,
    amountTendered: money(tendered),
    changeDue: money(Math.max(0, tendered - paid)),
    amountPaid: money(paid),
    amountOnCredit: money(onCredit),
    creditOriginalAmount: money(onCredit),
    cashierName: state.settings.cashierName,
    customerName: args.customerName || '',
    customerPhone: phone,
    notes: args.notes || '',
    syncStatus: 'PENDING',
    itemCount: cart.itemCount,
    items: cart.items.map((line, idx) => ({
      id: idx + 1,
      saleId: '',
      variantId: line.variantId,
      sku: line.sku,
      productName: line.productName,
      size: line.size,
      color: line.color,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      unitCost: '0.00',
      discountAmount: line.discountAmount,
      lineTotal: line.lineTotal,
    })),
    creditPayments: [],
  };
  state.sales.unshift(sale);
  state.cart = [];
  state.activeDiscountId = '';
  state.pending += 1;
  save(state);
  return sale;
}

export async function mockInvoke(command, args = {}) {
  const state = load();
  switch (command) {
    case 'is_initialized':
      return {
        initialized: Boolean(state.settings.initialized),
        storeName: state.settings.storeName || '',
        username: state.settings.username || '',
      };
    case 'complete_onboarding': {
      const storeCode = String(args.storeCode || '').trim().toUpperCase();
      const username = String(args.username || '').trim();
      const password = String(args.password || '');
      const passwordConfirm = String(args.passwordConfirm || '');
      const boundCode = storeCode || 'STORAGE';
      if (!username) throw new Error('Username is required.');
      if (password.length < 8) throw new Error('Password must be at least 8 characters.');
      if (password !== passwordConfirm) throw new Error('Password confirmation does not match.');
      state.settings.storeName = boundCode === 'STORAGE' ? 'Main Storage' : boundCode;
      state.settings.storeCode = boundCode;
      state.settings.storeId = boundCode === 'STORAGE' ? 'storage' : boundCode;
      state.settings.username = username;
      state.settings.cashierName = username;
      state.settings.hasToken = true;
      state.settings.initialized = true;
      state.logs.push({ action: 'ONBOARDING_COMPLETE', at: new Date().toISOString() });
      save(state);
      return state.settings;
    }
    case 'get_settings':
      return state.settings;
    case 'save_settings':
      state.settings = { ...state.settings, ...args, hasToken: state.settings.hasToken };
      save(state);
      return state.settings;
    case 'login_server':
      if (!args.username || !args.password) {
        throw new Error('Username and password are required.');
      }
      state.settings.username = args.username;
      state.settings.hasToken = true;
      save(state);
      return state.settings;
    case 'logout_server':
      if (Number(state.pending) > 0) {
        throw new Error('Sync pending event(s) before changing store.');
      }
      state.settings.hasToken = false;
      state.settings.initialized = false;
      state.settings.storeId = '';
      state.settings.storeCode = '';
      state.settings.storeName = '';
      state.settings.username = '';
      save(state);
      return state.settings;
    case 'seed_demo_catalog':
      if (!state.catalog.length) state.catalog = seedCatalog();
      save(state);
      return state.catalog.length;
    case 'lookup_variant':
      return findVariant(state, args.query);
    case 'search_catalog': {
      const q = String(args.query || '').trim().toLowerCase();
      if (!q) return state.catalog;
      return state.catalog.filter((v) =>
        [v.sku, v.barcode, v.productName, v.styleCode, v.size, v.color]
          .join(' ')
          .toLowerCase()
          .includes(q),
      );
    }
    case 'browse_products': {
      const byId = new Map();
      for (const variant of state.catalog) {
        const product = byId.get(variant.productId) || {
          id: variant.productId,
          name: variant.productName,
          styleCode: variant.styleCode,
          categoryName: variant.categoryName,
          variantCount: 0,
          totalStock: 0,
          isActive: true,
        };
        product.variantCount += 1;
        product.totalStock += Number(variant.quantityOnHand || 0);
        byId.set(variant.productId, product);
      }
      const q = String(args.query || '').trim().toLowerCase();
      const rows = [...byId.values()]
        .filter((product) => !q || [product.name, product.styleCode, product.categoryName].join(' ').toLowerCase().includes(q))
        .sort((a, b) => a.name.localeCompare(b.name));
      const offset = Math.max(0, Number(args.offset) || 0);
      const limit = Math.max(1, Math.min(100, Number(args.limit) || 50));
      return rows.slice(offset, offset + limit);
    }
    case 'browse_variants': {
      const q = String(args.query || '').trim().toLowerCase();
      const rows = state.catalog
        .filter((variant) => !q || [
          variant.sku, variant.barcode, variant.productName, variant.styleCode,
          variant.categoryName, variant.size, variant.color,
        ].join(' ').toLowerCase().includes(q))
        .sort((a, b) => a.productName.localeCompare(b.productName) || a.sku.localeCompare(b.sku));
      const offset = Math.max(0, Number(args.offset) || 0);
      const limit = Math.max(1, Math.min(100, Number(args.limit) || 50));
      return rows.slice(offset, offset + limit);
    }
    case 'browse_categories': {
      const byName = new Map();
      for (const variant of state.catalog) {
        const name = variant.categoryName || 'Uncategorized';
        const category = byName.get(name) || {
          id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          name,
          code: name.toUpperCase().replace(/[^A-Z0-9]+/g, ''),
          description: '',
          productCount: 0,
          isActive: true,
          products: new Set(),
        };
        category.products.add(variant.productId);
        category.productCount = category.products.size;
        byName.set(name, category);
      }
      const q = String(args.query || '').trim().toLowerCase();
      const rows = [...byName.values()]
        .filter((category) => !q || [category.name, category.code].join(' ').toLowerCase().includes(q))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((category) => ({
          id: category.id,
          name: category.name,
          code: category.code,
          description: category.description,
          productCount: category.productCount,
          isActive: category.isActive,
        }));
      const offset = Math.max(0, Number(args.offset) || 0);
      const limit = Math.max(1, Math.min(100, Number(args.limit) || 50));
      return rows.slice(offset, offset + limit);
    }
    case 'get_cart':
      return snapshot(state);
    case 'cart_add': {
      const variant = state.catalog.find((v) => v.id === args.variantId);
      if (!variant) throw new Error('SKU not found in local catalog.');
      const qty = args.quantity || 1;
      const existing = state.cart.find((l) => l.variantId === args.variantId);
      const next = (existing?.quantity || 0) + qty;
      if (next > variant.quantityOnHand) {
        throw new Error(
          `Out of stock: ${variant.sku} has ${variant.quantityOnHand} on hand, cart would need ${next}.`,
        );
      }
      if (existing) existing.quantity = next;
      else {
        state.cart.push({
          variantId: variant.id,
          productName: variant.productName,
          sku: variant.sku,
          quantity: qty,
          unitPrice: variant.price,
          discountAmount: '0.00',
        });
      }
      save(state);
      return snapshot(state);
    }
    case 'cart_update_qty': {
      const variant = state.catalog.find((v) => v.id === args.variantId);
      if (args.quantity <= 0) {
        state.cart = state.cart.filter((l) => l.variantId !== args.variantId);
      } else {
        if (variant && args.quantity > variant.quantityOnHand) {
          throw new Error(`Out of stock: only ${variant.quantityOnHand} units available for this SKU.`);
        }
        const line = state.cart.find((l) => l.variantId === args.variantId);
        if (!line) throw new Error('That line is not in the cart.');
        line.quantity = args.quantity;
      }
      save(state);
      return snapshot(state);
    }
    case 'cart_remove':
      state.cart = state.cart.filter((l) => l.variantId !== args.variantId);
      save(state);
      return snapshot(state);
    case 'cart_clear':
      state.cart = [];
      state.activeDiscountId = '';
      save(state);
      return snapshot(state);
    case 'list_discounts':
      return (state.discounts || []).filter((d) => d.isActive);
    case 'cart_apply_discount':
      if (!args.discountId) {
        state.activeDiscountId = '';
      } else {
        const found = (state.discounts || []).find((d) => d.id === args.discountId && d.isActive);
        if (!found) throw new Error('Discount is not active.');
        state.activeDiscountId = found.id;
      }
      save(state);
      return snapshot(state);
    case 'cart_create_adhoc_discount': {
      const name = String(args.name || '').trim();
      const discountType = String(args.discountType || 'PERCENT').toUpperCase();
      const val = Number(args.value || 0);
      if (!name) throw new Error('Discount name is required.');
      if (val <= 0) throw new Error('Discount value must be greater than zero.');
      if (discountType === 'PERCENT' && val > 100) throw new Error('Percentage cannot exceed 100%.');
      const created = {
        id: crypto.randomUUID(),
        name,
        discountType,
        value: money(val),
        isActive: true,
        source: 'POS_ADHOC',
        oneShot: Boolean(args.oneShot),
        createdByName: state.settings.username || state.settings.cashierName || 'pos',
        customerName: String(args.customerName || '').trim(),
        customerPhone: String(args.customerPhone || '').trim(),
        variantIds: Array.isArray(args.variantIds) ? args.variantIds : [],
      };
      state.discounts.unshift(created);
      state.activeDiscountId = created.id;
      save(state);
      return snapshot(state);
    }
    case 'checkout':
      return performCheckout(state, args);
    case 'quick_sale': {
      const q = String(args.query || '').trim();
      if (!q) throw new Error('Scan a barcode or SKU.');
      const variant = findVariant(state, q);
      if (!variant) throw new Error(`No SKU or barcode matched “${q}”.`);
      if (!variant.isActive) throw new Error('This SKU is inactive and cannot be sold.');
      if (Number(variant.quantityOnHand) < 1) {
        throw new Error(`Out of stock: ${variant.sku} has 0 on hand.`);
      }
      const savedCart = state.cart.map((line) => ({ ...line }));
      const savedDiscount = state.activeDiscountId;
      state.cart = [{
        variantId: variant.id,
        productName: variant.productName,
        sku: variant.sku,
        quantity: 1,
        unitPrice: variant.price,
        discountAmount: '0.00',
      }];
      state.activeDiscountId = '';
      try {
        const sale = performCheckout(state, {
          paymentMethod: 'CASH',
          notes: 'Direct sale',
        });
        state.cart = savedCart;
        state.activeDiscountId = savedDiscount;
        save(state);
        return sale;
      } catch (error) {
        state.cart = savedCart;
        state.activeDiscountId = savedDiscount;
        save(state);
        throw error;
      }
    }
    case 'record_credit_payment': {
      const sale = state.sales.find((s) => s.id === args.saleId);
      if (!sale) throw new Error('Sale not found.');
      const payAmt = Number(args.amount || 0);
      if (payAmt <= 0) throw new Error('Payment must be greater than zero.');
      const outstanding = Number(sale.amountOnCredit || 0);
      if (payAmt > outstanding + 0.001) throw new Error('Payment exceeds remaining credit balance.');
      sale.amountOnCredit = money(Math.max(0, outstanding - payAmt));
      sale.amountPaid = money(Number(sale.amountPaid || 0) + payAmt);
      sale.creditPayments = sale.creditPayments || [];
      sale.creditPayments.unshift({
        id: crypto.randomUUID(),
        saleId: sale.id,
        customerPhone: sale.customerPhone,
        amount: money(payAmt),
        cashierName: state.settings.cashierName,
        notes: String(args.notes || ''),
        receivedAt: new Date().toISOString(),
        syncStatus: 'PENDING',
      });
      state.pending += 1;
      save(state);
      return sale;
    }
    case 'list_generated_barcodes':
      return state.catalog
        .filter((v) => (v.barcodeSource || 'GENERATED') === 'GENERATED' && (v.barcodeStatus || 'GENERATED') === 'GENERATED' && v.barcode)
        .map((v) => ({
          id: v.id,
          productName: v.productName,
          sku: v.sku,
          barcode: v.barcode,
          size: v.size,
          color: v.color,
          price: v.price,
        }));
    case 'qz_certificate':
      throw new Error('QZ Tray signing needs the installed ClothPos app signed in to ClothStock.');
    case 'qz_sign':
      throw new Error('QZ Tray signing needs the installed ClothPos app signed in to ClothStock.');
    case 'install_qz_certificate':
      throw new Error('Install the ClothPos app to write the QZ Tray certificate on this computer.');
    case 'confirm_barcodes_printed': {
      const ids = new Set(args.variantIds || []);
      let count = 0;
      state.catalog = state.catalog.map((v) => {
        if (!ids.has(v.id) || v.barcodeStatus === 'PRINTED') return v;
        count += 1;
        return { ...v, barcodeStatus: 'PRINTED', printedAt: new Date().toISOString() };
      });
      state.pending += count ? 1 : 0;
      save(state);
      return count;
    }
    case 'list_sales':
      return state.sales;
    case 'get_sale':
      return state.sales.find((s) => s.id === args.saleId);
    case 'get_sync_status':
      return {
        pendingEvents: state.pending,
        lastAppliedSeq: state.settings.lastAppliedSeq,
        lastError: null,
        lastSyncedAt: null,
        syncing: false,
      };
    case 'export_sync_status':
      return { cancelled: false, saved: true, path: 'browser-preview-store-export.json' };
    case 'import_server_events':
      state.pending = 0;
      state.sales = state.sales.map((sale) => ({ ...sale, syncStatus: 'SYNCED' }));
      save(state);
      return 'Server events imported: 0 applied, local sales marked synced.';
    case 'sync_now':
      state.pending = 0;
      state.sales = state.sales.map((s) => ({ ...s, syncStatus: 'SYNCED' }));
      save(state);
      return {
        pulled: 0,
        pushed: state.sales.length,
        catalogImported: 0,
        errors: ['Browser preview cannot reach ClothStock. Run `npm run tauri dev` to sync.'],
        skippedNotices: [],
        lastAppliedSeq: 0,
      };
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}
