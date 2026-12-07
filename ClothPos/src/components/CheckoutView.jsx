import { useState } from 'react';
import formatMoney from '../utils/formatMoney.js';
import { truncateLabel } from '../utils/truncateLabel.js';

function VariantPicker({ product, onAdd }) {
  const [quantities, setQuantities] = useState({});
  if (!product) return null;
  return (
    <div className="mt-space-md bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-md">
      <div className="mb-3">
        <h3 className="font-headline-sm">{product.name} variants</h3>
        <p className="font-label-sm text-outline">Choose size and color</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {product.variants.map((variant) => {
          const out = variant.quantityOnHand <= 0;
          const quantity = Math.max(1, Number(quantities[variant.id] || 1));
          return (
            <div
              key={variant.id}
              className="text-left border border-outline-variant/30 rounded-lg p-3 disabled:opacity-50"
            >
              <div className="flex justify-between gap-2">
                <span className="font-label-md">{variant.size} / {variant.color}</span>
                <span className="font-mono text-on-surface">{formatMoney(variant.price)}</span>
              </div>
              <div className="mt-1 font-label-sm font-mono text-outline" title={product.name}>
                {truncateLabel(product.name)} · {variant.sku} · {out ? 'Out of stock' : `${variant.quantityOnHand} available`}
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  type="number"
                  min="1"
                  max={variant.quantityOnHand}
                  value={quantity}
                  disabled={out}
                  onChange={(event) => setQuantities((current) => ({
                    ...current,
                    [variant.id]: Math.min(variant.quantityOnHand, Math.max(1, Number(event.target.value || 1))),
                  }))}
                  className="w-20 h-9 px-2 rounded border border-outline-variant/40"
                />
                <button
                  type="button"
                  onClick={() => onAdd({ ...variant, quantity })}
                  disabled={out}
                  className="flex-1 h-9 rounded-lg bg-primary text-on-primary disabled:opacity-50"
                >
                  Add
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AdhocDiscountForm({ cartItems, onCreate, onCancel }) {
  const [name, setName] = useState('');
  const [discountType, setDiscountType] = useState('PERCENT');
  const [value, setValue] = useState('');
  const [oneShot, setOneShot] = useState(true);
  const [scopeAll, setScopeAll] = useState(true);
  const [selectedVariantIds, setSelectedVariantIds] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [error, setError] = useState('');

  function toggleVariant(variantId) {
    setSelectedVariantIds((prev) =>
      prev.includes(variantId) ? prev.filter((id) => id !== variantId) : [...prev, variantId],
    );
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    const cleanName = name.trim();
    const numVal = Number(value);
    if (!cleanName) {
      setError('Name is required.');
      return;
    }
    if (Number.isNaN(numVal) || numVal <= 0) {
      setError('Value must be positive.');
      return;
    }
    if (discountType === 'PERCENT' && numVal > 100) {
      setError('Percent cannot exceed 100%.');
      return;
    }
    if (!scopeAll && selectedVariantIds.length === 0) {
      setError('Select at least one cart SKU or choose whole cart.');
      return;
    }
    try {
      await onCreate({
        name: cleanName,
        discountType,
        value: String(numVal),
        oneShot,
        variantIds: scopeAll ? [] : selectedVariantIds,
        customerName: customerName.trim() || null,
        customerPhone: customerPhone.trim() || null,
      });
      onCancel();
    } catch (err) {
      setError(err?.message || 'Could not apply ad-hoc discount.');
    }
  }

  return (
    <form onSubmit={submit} className="mt-2 p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30 space-y-2 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-on-surface">New Spot Discount</span>
        <button type="button" onClick={onCancel} className="text-outline hover:text-error">Cancel</button>
      </div>
      {error && <p className="text-error">{error}</p>}
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Reason / name (e.g. Loyalty 10%)"
        className="w-full h-8 px-2 rounded bg-surface-container-lowest border border-outline-variant/30"
      />
      <div className="grid grid-cols-2 gap-1.5">
        <select
          value={discountType}
          onChange={(e) => setDiscountType(e.target.value)}
          className="h-8 px-2 rounded bg-surface-container-lowest border border-outline-variant/30"
        >
          <option value="PERCENT">Percent (%)</option>
          <option value="AMOUNT">Fixed ($)</option>
        </select>
        <input
          type="number"
          min="0.01"
          max={discountType === 'PERCENT' ? '100' : undefined}
          step="0.01"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Value"
          className="h-8 px-2 rounded bg-surface-container-lowest border border-outline-variant/30 font-mono"
        />
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <input
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          placeholder="Customer name (opt.)"
          className="h-8 px-2 rounded bg-surface-container-lowest border border-outline-variant/30"
        />
        <input
          value={customerPhone}
          onChange={(e) => setCustomerPhone(e.target.value)}
          placeholder="Customer phone (opt.)"
          className="h-8 px-2 rounded bg-surface-container-lowest border border-outline-variant/30 font-mono"
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={oneShot} onChange={(e) => setOneShot(e.target.checked)} />
          <span>One-time sale only</span>
        </label>
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={scopeAll} onChange={(e) => setScopeAll(e.target.checked)} />
          <span>Whole cart</span>
        </label>
      </div>
      {!scopeAll && cartItems.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-0.5">
          {cartItems.map((line) => {
            const active = selectedVariantIds.includes(line.variantId);
            return (
              <button
                key={line.variantId}
                type="button"
                onClick={() => toggleVariant(line.variantId)}
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                  active ? 'bg-primary text-on-primary border-primary' : 'bg-surface-container-lowest border-outline-variant/40'
                }`}
              >
                {line.sku}
              </button>
            );
          })}
        </div>
      )}
      <button type="submit" className="w-full h-8 rounded bg-primary text-on-primary font-semibold">
        Create &amp; Apply Discount
      </button>
    </form>
  );
}

export default function CheckoutView({
  query,
  scanRef,
  products,
  selectedProductId,
  setSelectedProductId,
  cart,
  discounts,
  onQuery,
  onScan,
  onAdd,
  onQty,
  onRemove,
  onClear,
  onApplyDiscount,
  onCreateAdhocDiscount,
  onPay,
}) {
  const [showAdhocForm, setShowAdhocForm] = useState(false);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-5 gap-space-md">
      <section className="xl:col-span-3 space-y-space-md">
        <form
          onSubmit={onScan}
          className="bg-surface-container-lowest p-space-md rounded-xl border border-outline-variant/30 shadow-sm"
        >
          <label className="font-label-sm text-outline uppercase tracking-wider">Scan barcode or SKU</label>
          <div className="mt-2 relative">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]">
              barcode_scanner
            </span>
            <input
              ref={scanRef}
              value={query}
              data-scan-catcher="1"
              onChange={(e) => onQuery(e.target.value)}
              placeholder="Scan or type SKU / barcode / style"
              className="w-full h-12 pl-11 pr-3 bg-surface-container-low rounded-lg font-body-lg text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary/40"
            />
          </div>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-space-sm">
          {(products || []).map((product) => {
            const inStock = product.variants.reduce((sum, variant) => sum + Math.max(0, variant.quantityOnHand), 0);
            return (
              <button
                key={product.id}
                type="button"
                onClick={() => setSelectedProductId(product.id)}
                className={`text-left bg-surface-container-lowest p-space-md rounded-xl shadow-sm border flex flex-col justify-between hover:shadow-md transition-shadow ${selectedProductId === product.id ? 'border-primary ring-2 ring-primary/20' : 'border-outline-variant/30'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-headline-sm text-body-lg text-on-surface font-semibold leading-snug">{product.name}</span>
                  <span className="font-label-sm text-[10px] bg-secondary-fixed text-on-secondary-fixed px-1.5 py-0.5 rounded font-mono font-bold shrink-0">
                    {(product.categoryName || 'SKU').toUpperCase()}
                  </span>
                </div>
                <div className="mt-space-sm flex justify-between font-body-sm text-on-surface-variant">
                  <span className={inStock <= 0 ? 'text-error font-bold' : 'text-[#047857]'}>
                    {inStock <= 0 ? 'Out of stock' : `${inStock} units across ${product.variants.length} variants`}
                  </span>
                  <span className="font-mono text-on-surface">{product.styleCode}</span>
                </div>
              </button>
            );
          })}
        </div>
        {selectedProductId && (
          <VariantPicker
            product={(products || []).find((item) => item.id === selectedProductId)}
            onAdd={onAdd}
          />
        )}
        {(products || []).length === 0 && (
          <div className="text-center py-16 text-on-surface-variant font-body-md bg-surface-container-lowest rounded-xl border border-outline-variant/30">
            <span className="material-symbols-outlined text-[48px] block mb-2 opacity-40">inventory_2</span>
            <p className="font-semibold text-on-surface">No matching products found</p>
            <p className="text-body-sm mt-1">Try a barcode, SKU, or style code. Sync catalog from Settings if this terminal is empty.</p>
          </div>
        )}
      </section>

      <aside className="xl:col-span-2 bg-surface-container-lowest rounded-xl border border-outline-variant/30 shadow-sm flex flex-col min-h-[540px]">
        <div className="px-space-md py-space-sm border-b border-outline-variant/30 flex items-center justify-between">
          <div>
            <h2 className="font-headline-sm text-on-surface">Cart</h2>
            <p className="font-label-sm text-outline">{cart?.itemCount || 0} ITEMS</p>
          </div>
          <button type="button" onClick={onClear} className="font-label-sm text-on-surface-variant hover:text-error">
            Clear
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-space-md space-y-2">
          {(cart?.items || []).map((line) => (
            <div key={line.variantId} className="border border-outline-variant/30 rounded-lg p-space-sm">
              <div className="flex justify-between gap-2">
                <div>
                  <div className="font-headline-sm text-[14px]" title={line.productName}>
                    {truncateLabel(line.productName)}
                  </div>
                  <div className="font-label-sm text-[10px] text-outline font-mono">
                    {line.sku} · {line.size}/{line.color}
                  </div>
                </div>
                <button type="button" onClick={() => onRemove(line.variantId)} className="text-outline hover:text-error">
                  <span className="material-symbols-outlined text-[16px]">delete</span>
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="w-7 h-7 rounded bg-surface-container-low"
                    onClick={() => onQty(line.variantId, line.quantity - 1)}
                  >
                    −
                  </button>
                  <span className="w-8 text-center font-mono">{line.quantity}</span>
                  <button
                    type="button"
                    className="w-7 h-7 rounded bg-surface-container-low"
                    onClick={() => onQty(line.variantId, line.quantity + 1)}
                  >
                    +
                  </button>
                </div>
                <span className="font-mono font-semibold">{formatMoney(line.lineTotal)}</span>
              </div>
            </div>
          ))}
          {!cart?.items?.length && (
            <p className="text-on-surface-variant text-center py-12">Scan a barcode to start a sale.</p>
          )}
        </div>

        {/* Discounts Picker & Ad-Hoc Creator */}
        {cart?.items?.length > 0 && (
          <div className="px-space-md py-2 border-t border-outline-variant/20 bg-surface-container-low/30 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label-sm text-[11px] uppercase tracking-wider text-outline font-semibold">Discount</span>
              <button
                type="button"
                onClick={() => setShowAdhocForm((v) => !v)}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                {showAdhocForm ? 'Close' : '+ Spot Discount'}
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={cart?.discountId || ''}
                onChange={(e) => onApplyDiscount(e.target.value || null)}
                className="flex-1 h-8 px-2 rounded-lg bg-surface-container-lowest border border-outline-variant/30 text-xs"
              >
                <option value="">No discount</option>
                {(discounts || []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.discountType === 'PERCENT' ? `${d.value}%` : formatMoney(d.value)})
                    {d.variantIds?.length ? ` · ${d.variantIds.length} SKU` : ''}
                  </option>
                ))}
              </select>
              {cart?.discountId && (
                <button
                  type="button"
                  onClick={() => onApplyDiscount(null)}
                  className="h-8 px-2 rounded bg-surface-container text-xs hover:text-error"
                  title="Remove discount"
                >
                  ✕
                </button>
              )}
            </div>
            {showAdhocForm && (
              <AdhocDiscountForm
                cartItems={cart?.items || []}
                onCreate={onCreateAdhocDiscount}
                onCancel={() => setShowAdhocForm(false)}
              />
            )}
          </div>
        )}

        <div className="p-space-md border-t border-outline-variant/30 space-y-1.5">
          <div className="flex justify-between text-sm">
            <span>Subtotal</span>
            <span className="font-mono">{formatMoney(cart?.subtotal)}</span>
          </div>
          {(Number(cart?.discountAmount || 0) > 0 || cart?.isDiscounted) && (
            <div className="flex justify-between text-sm text-amber-800">
              <span>Discount{cart?.discountName ? ` (${cart.discountName})` : ''}</span>
              <span className="font-mono">-{formatMoney(cart?.discountAmount)}</span>
            </div>
          )}
          <div className="flex justify-between text-sm text-on-surface-variant">
            <span>Tax ({Number(cart?.taxRatePercent || 0)}%)</span>
            <span className="font-mono">{formatMoney(cart?.taxAmount)}</span>
          </div>
          <div className="flex justify-between font-headline-sm pt-1.5 border-t border-outline-variant/20">
            <span>Total</span>
            <span className="font-mono">{formatMoney(cart?.totalAmount)}</span>
          </div>
          <button
            type="button"
            disabled={!cart?.items?.length}
            onClick={onPay}
            className="w-full h-11 mt-2 rounded-lg bg-primary text-on-primary font-headline-sm disabled:opacity-40"
          >
            Pay {formatMoney(cart?.totalAmount)}
          </button>
        </div>
      </aside>
    </div>
  );
}
