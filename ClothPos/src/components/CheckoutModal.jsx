import { useState } from 'react';
import formatMoney from '../utils/formatMoney.js';

const PAYMENT_METHODS = [
  { id: 'CASH', label: 'Cash', icon: 'payments' },
  { id: 'CARD', label: 'Card', icon: 'credit_card' },
  { id: 'MOBILE', label: 'Mobile Money', icon: 'smartphone' },
  { id: 'CREDIT', label: 'Credit', icon: 'credit_score' },
  { id: 'MIXED', label: 'Mixed / Partial', icon: 'account_balance_wallet' },
];

export default function CheckoutModal({ cart, onClose, onConfirm, completedSale, busy }) {
  const total = Number(cart?.totalAmount || 0);
  const [method, setMethod] = useState('CASH');
  const [amountPaid, setAmountPaid] = useState(total.toFixed(2));
  const [tendered, setTendered] = useState(total.toFixed(2));
  const [customerName, setCustomerName] = useState(cart?.appliedDiscount?.customerName || '');
  const [customerPhone, setCustomerPhone] = useState(cart?.appliedDiscount?.customerPhone || '');
  const [notes, setNotes] = useState('');
  const [localError, setLocalError] = useState('');

  const supportsPartialCredit = method === 'CREDIT' || method === 'MIXED';
  const effectivePaid = supportsPartialCredit
    ? Math.max(0, Math.min(total, Number(amountPaid === '' ? (method === 'CREDIT' ? 0 : total) : amountPaid)))
    : total;
  const onCredit = Math.max(0, Number((total - effectivePaid).toFixed(2)));
  const needsPhone = onCredit > 0.001;
  const change = Math.max(0, Number(tendered || 0) - effectivePaid);

  function selectMethod(nextMethod) {
    setMethod(nextMethod);
    setLocalError('');
    if (nextMethod === 'CREDIT') {
      setAmountPaid('0.00');
      setTendered('0.00');
    } else {
      setAmountPaid(total.toFixed(2));
      setTendered(total.toFixed(2));
    }
  }

  function handleConfirm() {
    setLocalError('');
    if (needsPhone && !customerPhone.trim()) {
      setLocalError('Customer phone number is required whenever a sale has credit.');
      return;
    }
    onConfirm({
      paymentMethod: method,
      amountTendered: String(tendered === '' ? effectivePaid.toFixed(2) : tendered),
      amountPaid: effectivePaid.toFixed(2),
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      notes: notes.trim(),
    });
  }

  if (completedSale) {
    const creditDue = Number(completedSale.amountOnCredit || 0);
    return (
      <div className="fixed inset-0 bg-primary/40 z-[80] flex items-center justify-center p-4">
        <div className="bg-surface-container-lowest rounded-xl shadow-xl w-full max-w-md p-space-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="material-symbols-outlined text-[#047857]">check_circle</span>
            <h3 className="font-headline-md">Sale complete</h3>
          </div>
          <p className="font-label-lg text-on-surface-variant">{completedSale.receiptNumber}</p>
          <p className="font-headline-lg mt-2">{formatMoney(completedSale.totalAmount)}</p>
          <p className="font-body-sm text-on-surface-variant mt-1">
            {completedSale.paymentMethod} · Paid {formatMoney(completedSale.amountPaid)} · Change {formatMoney(completedSale.changeDue)}
          </p>
          {Number(completedSale.discountAmount || 0) > 0 && (
            <p className="font-body-sm text-amber-800 mt-1">
              Discount ({completedSale.discountName || 'Applied'}): -{formatMoney(completedSale.discountAmount)}
            </p>
          )}
          {Number(completedSale.taxAmount || 0) > 0 && (
            <p className="font-body-sm text-on-surface-variant mt-1">
              Tax ({Number(completedSale.taxRatePercent || 0)}%): {formatMoney(completedSale.taxAmount)}
            </p>
          )}
          {creditDue > 0 && (
            <p className="font-body-sm text-error font-semibold mt-1">
              On Credit: {formatMoney(creditDue)} ({completedSale.customerPhone})
            </p>
          )}
          <p className="font-label-sm text-outline mt-2">Queued for ClothStock sync</p>
          <button type="button" onClick={onClose} className="mt-4 w-full h-10 rounded-lg bg-primary text-on-primary">
            New sale
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-primary/40 z-[80] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-surface-container-lowest rounded-xl shadow-xl w-full max-w-lg p-space-lg my-auto">
        <div className="flex items-start justify-between mb-3">
          <div>
            <h3 className="font-headline-md">Checkout</h3>
            <p className="font-label-sm text-outline">
              TOTAL {formatMoney(total)}
              {Number(cart?.discountAmount || 0) > 0 ? ` · DISC -${formatMoney(cart.discountAmount)}` : ''}
              {Number(cart?.taxAmount || 0) > 0 ? ` · TAX ${formatMoney(cart.taxAmount)}` : ''}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-on-surface-variant">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {localError && (
          <p className="mb-3 rounded-lg bg-error-container p-2.5 text-sm text-on-error-container">{localError}</p>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4">
          {PAYMENT_METHODS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => selectMethod(item.id)}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm ${
                method === item.id
                  ? 'bg-primary text-on-primary border-primary'
                  : 'border-outline-variant/40 text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>

        {supportsPartialCredit && (
          <div className="grid grid-cols-2 gap-3 mb-3 p-3 rounded-lg bg-surface-container-low">
            <label className="flex flex-col gap-1">
              <span className="font-label-sm text-outline uppercase">Paid now</span>
              <input
                type="number"
                min="0"
                max={total}
                step="0.01"
                value={amountPaid}
                onChange={(e) => {
                  setAmountPaid(e.target.value);
                  setTendered(e.target.value);
                }}
                className="h-9 px-2.5 rounded bg-surface-container-lowest font-mono"
              />
            </label>
            <div className="flex flex-col justify-center">
              <span className="font-label-sm text-outline uppercase">Balance on credit</span>
              <span className={`font-mono font-bold text-base ${onCredit > 0 ? 'text-error' : 'text-[#047857]'}`}>
                {formatMoney(onCredit)}
              </span>
            </div>
          </div>
        )}

        {(method === 'CASH' || (method === 'MIXED' && effectivePaid > 0)) && (
          <label className="flex flex-col gap-1 mb-3">
            <span className="font-label-sm text-outline uppercase">Amount tendered</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={tendered}
              onChange={(e) => setTendered(e.target.value)}
              className="h-10 px-3 rounded-lg bg-surface-container-low focus:outline-none font-mono"
            />
            <span className="font-label-md text-on-surface-variant">Change due {formatMoney(change)}</span>
          </label>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <label className="flex flex-col gap-1">
            <span className="font-label-sm text-outline uppercase">
              Customer phone {needsPhone ? <span className="text-error">*</span> : '(opt.)'}
            </span>
            <input
              required={needsPhone}
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="+1 555 0100"
              className="h-10 px-3 rounded-lg bg-surface-container-low focus:outline-none font-mono"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label-sm text-outline uppercase">Customer name</span>
            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Walk-in"
              className="h-10 px-3 rounded-lg bg-surface-container-low focus:outline-none"
            />
          </label>
        </div>

        <label className="flex flex-col gap-1 mb-4">
          <span className="font-label-sm text-outline uppercase">Notes</span>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="h-10 px-3 rounded-lg bg-surface-container-low focus:outline-none"
          />
        </label>

        <button
          type="button"
          disabled={busy}
          onClick={handleConfirm}
          className="w-full h-11 rounded-lg bg-primary text-on-primary font-headline-sm disabled:opacity-50"
        >
          {busy ? 'Processing…' : onCredit > 0 ? `Confirm (${formatMoney(onCredit)} Credit)` : `Confirm ${method} payment`}
        </button>
      </div>
    </div>
  );
}
