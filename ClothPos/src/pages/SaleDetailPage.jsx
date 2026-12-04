import { useEffect, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router';
import { pos } from '../api/pos';
import formatMoney from '../utils/formatMoney.js';
import { truncateLabel } from '../utils/truncateLabel.js';

export default function SaleDetailPage() {
  const { saleId } = useParams();
  const { onRecordCreditPayment } = useOutletContext() || {};
  const [sale, setSale] = useState(null);
  const [error, setError] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  useEffect(() => {
    let active = true;
    pos('get_sale', { saleId })
      .then((row) => {
        if (active) setSale(row);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load this sale.');
      });
    return () => {
      active = false;
    };
  }, [saleId]);

  if (error) {
    return (
      <section className="rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-space-lg space-y-3">
        <Link to="/sales" className="font-label-sm text-secondary">← Sales</Link>
        <p className="text-error">{error}</p>
      </section>
    );
  }

  if (!sale) {
    return (
      <section className="rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-space-lg text-on-surface-variant">
        Loading receipt…
      </section>
    );
  }

  const outstandingCredit = Number(sale.amountOnCredit || 0);
  const originalCredit = Number(sale.creditOriginalAmount || 0);
  const payments = sale.creditPayments || [];

  async function submitRepayment(event) {
    event.preventDefault();
    if (!onRecordCreditPayment) return;
    setPayBusy(true);
    try {
      const updated = await onRecordCreditPayment({
        saleId: sale.id,
        amount: String(payAmount),
        notes: payNotes.trim(),
      });
      setSale(updated);
      setPayAmount('');
      setPayNotes('');
    } finally {
      setPayBusy(false);
    }
  }

  return (
    <section className="space-y-space-md">
      <div className="flex items-center justify-between gap-3">
        <Link to="/sales" className="font-label-sm text-secondary">← Sales</Link>
        <span
          className={`font-label-sm text-[10px] px-1.5 py-0.5 rounded font-mono font-bold ${
            sale.syncStatus === 'SYNCED'
              ? 'bg-[#ecfdf5] text-[#047857]'
              : 'bg-surface-container text-on-surface-variant'
          }`}
        >
          {sale.syncStatus}
        </span>
      </div>
      <div className="rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-space-lg space-y-space-md">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-label-sm text-outline uppercase tracking-wider">Receipt</p>
            <h1 className="font-headline-md text-on-surface">{sale.receiptNumber}</h1>
            <p className="font-body-sm text-on-surface-variant">
              {new Date(sale.soldAt).toLocaleString()} · {sale.paymentMethod} · {sale.status}
            </p>
          </div>
          {outstandingCredit > 0 && (
            <span className="font-mono text-xs px-2 py-1 rounded bg-error-container text-on-error-container font-bold">
              CREDIT DUE: {formatMoney(outstandingCredit)}
            </span>
          )}
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-body-sm">
          <div>
            <dt className="text-outline uppercase text-[11px]">Cashier</dt>
            <dd>{sale.cashierName || '—'}</dd>
          </div>
          <div>
            <dt className="text-outline uppercase text-[11px]">Customer</dt>
            <dd>{sale.customerName || 'Walk-in'}</dd>
          </div>
          <div>
            <dt className="text-outline uppercase text-[11px]">Customer Phone</dt>
            <dd className="font-mono">{sale.customerPhone || '—'}</dd>
          </div>
        </dl>

        {sale.notes ? <p className="font-body-sm text-on-surface-variant">{sale.notes}</p> : null}

        <div className="overflow-x-auto rounded-lg border border-outline-variant/20">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-container-low text-on-surface-variant">
              <tr>
                <th className="p-3">Item</th>
                <th className="p-3">SKU</th>
                <th className="p-3">Qty</th>
                <th className="p-3 text-right">Line</th>
              </tr>
            </thead>
            <tbody>
              {sale.items.map((item) => (
                <tr key={item.id} className="border-t border-outline-variant/20">
                  <td className="p-3">
                    <span title={item.productName}>{truncateLabel(item.productName)}</span>
                    <div className="text-[11px] text-on-surface-variant">
                      {item.size} · {item.color}
                    </div>
                  </td>
                  <td className="p-3 font-mono">{item.sku}</td>
                  <td className="p-3">{item.quantity}</td>
                  <td className="p-3 text-right font-mono">{formatMoney(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="ml-auto max-w-xs space-y-1 font-body-sm">
          <div className="flex justify-between"><span>Subtotal</span><span className="font-mono">{formatMoney(sale.subtotal)}</span></div>
          {Number(sale.discountAmount || 0) > 0 && (
            <div className="flex justify-between text-amber-800">
              <span>Discount{sale.discountName ? ` (${sale.discountName})` : ''}</span>
              <span className="font-mono">-{formatMoney(sale.discountAmount)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span>Tax ({Number(sale.taxRatePercent || 0)}%)</span>
            <span className="font-mono">{formatMoney(sale.taxAmount)}</span>
          </div>
          <div className="flex justify-between font-semibold text-on-surface pt-2 border-t border-outline-variant/20">
            <span>Total</span><span className="font-mono">{formatMoney(sale.totalAmount)}</span>
          </div>
          <div className="flex justify-between text-[#047857]"><span>Paid</span><span className="font-mono">{formatMoney(sale.amountPaid)}</span></div>
          <div className="flex justify-between"><span>Tendered / Change</span><span className="font-mono">{formatMoney(sale.amountTendered)} / {formatMoney(sale.changeDue)}</span></div>
          {originalCredit > 0 && (
            <>
              <div className="flex justify-between text-on-surface-variant"><span>Original Credit</span><span className="font-mono">{formatMoney(sale.creditOriginalAmount)}</span></div>
              <div className="flex justify-between font-semibold text-error"><span>Credit Remaining</span><span className="font-mono">{formatMoney(sale.amountOnCredit)}</span></div>
            </>
          )}
        </div>
      </div>

      {(originalCredit > 0 || payments.length > 0) && (
        <div className="rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-space-lg space-y-3">
          <h2 className="font-headline-sm">Credit Repayments</h2>
          {outstandingCredit > 0 && (
            <form onSubmit={submitRepayment} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  required
                  min="0.01"
                  max={outstandingCredit}
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder={`Max ${outstandingCredit.toFixed(2)}`}
                  className="h-10 flex-1 min-w-0 px-3 rounded-lg bg-surface-container-low font-mono"
                />
                <button
                  type="button"
                  onClick={() => setPayAmount(outstandingCredit.toFixed(2))}
                  className="h-10 px-3 rounded-lg bg-secondary-fixed text-on-secondary-fixed font-mono text-xs font-bold hover:opacity-90 shrink-0"
                  title="Fill remaining credit balance"
                >
                  Max
                </button>
              </div>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Notes (optional)"
                className="h-10 px-3 rounded-lg bg-surface-container-low sm:col-span-2"
              />
              <button
                type="submit"
                disabled={payBusy}
                className="h-10 rounded-lg bg-primary text-on-primary font-semibold disabled:opacity-50"
              >
                {payBusy ? 'Recording…' : 'Record Payment'}
              </button>
            </form>
          )}
          {payments.length > 0 ? (
            <div className="divide-y divide-outline-variant/20 text-sm">
              {payments.map((p) => {
                const isSkipped = p.syncStatus === 'SKIPPED';
                return (
                  <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-mono text-xs">{new Date(p.receivedAt).toLocaleString()}</div>
                      <div className="text-xs text-outline">{p.cashierName || 'POS'} {p.notes ? `· ${p.notes}` : ''}</div>
                    </div>
                    <div className="text-right font-mono font-semibold">
                      <span className={isSkipped ? 'line-through text-outline' : 'text-[#047857]'}>
                        {formatMoney(p.amount)}
                      </span>
                      <div className={`text-[10px] ${isSkipped ? 'text-amber-800 font-bold' : 'text-outline'}`}>
                        {isSkipped ? 'SKIPPED (Already settled)' : p.syncStatus}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-on-surface-variant">No credit payments recorded yet.</p>
          )}
        </div>
      )}
    </section>
  );
}
