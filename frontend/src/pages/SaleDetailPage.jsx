import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../api/client';
import { truncateLabel } from '../utils/truncateLabel';
import { formatApiError } from '../utils/apiError';
import formatMoney from '../utils/formatMoney';

function money(value) {
  return formatMoney(value);
}

export default function SaleDetailPage() {
  const { saleId } = useParams();
  const queryClient = useQueryClient();
  const [payAmount, setPayAmount] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState('');
  const [payNotice, setPayNotice] = useState('');

  const { data: sale, isLoading, isError } = useQuery({
    queryKey: ['sale', saleId],
    queryFn: () => apiClient.get(`/api/sales/${saleId}/`),
  });

  if (isLoading) {
    return <main className="p-space-lg text-on-surface-variant">Loading receipt…</main>;
  }
  if (isError || !sale) {
    return (
      <main className="p-space-lg space-y-3">
        <Link to="/backend/sales" className="text-secondary">← Sales</Link>
        <p className="text-error">Could not load this sale.</p>
      </main>
    );
  }

  const items = sale.items || [];
  const creditPayments = sale.credit_payments || [];
  const outstandingCredit = Number(sale.amount_on_credit || 0);
  const originalCredit = Number(sale.credit_original_amount || 0);

  async function recordPayment(event) {
    event.preventDefault();
    setPayBusy(true);
    setPayError('');
    setPayNotice('');
    try {
      const amount = Number(payAmount);
      if (Number.isNaN(amount) || amount <= 0) {
        setPayError('Enter a payment amount greater than zero.');
        setPayBusy(false);
        return;
      }
      await apiClient.post('/api/credit-payments/', {
        sale: sale.id,
        customer_phone: sale.customer_phone || '',
        amount,
        notes: payNotes.trim(),
      });
      setPayAmount('');
      setPayNotes('');
      setPayNotice('Credit repayment recorded.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sale', saleId] }),
        queryClient.invalidateQueries({ queryKey: ['sales'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-summary'] }),
      ]);
    } catch (err) {
      setPayError(formatApiError(err, 'Could not record credit payment.'));
    } finally {
      setPayBusy(false);
    }
  }

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-5xl w-full mx-auto pb-24 md:pb-12 space-y-space-md">
      <Link to="/backend/sales" className="font-label-sm text-secondary hover:underline">← Back to Sales</Link>

      <section className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-lg space-y-space-md">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-label-sm uppercase text-outline">Receipt</p>
            <h1 className="font-headline-lg text-on-surface">{sale.receipt_number || sale.id}</h1>
            <p className="text-on-surface-variant">
              {sale.sold_at ? new Date(sale.sold_at).toLocaleString() : '—'} · {sale.payment_method} · {sale.status}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(sale.is_discounted || Number(sale.discount_amount) > 0) && (
              <span className="px-2 py-1 rounded bg-amber-100 text-amber-800 font-mono text-xs font-bold">
                DISCOUNTED{sale.discount_name ? `: ${sale.discount_name}` : ''}
              </span>
            )}
            {outstandingCredit > 0 ? (
              <span className="px-2 py-1 rounded bg-error-container text-on-error-container font-mono text-xs font-bold">
                CREDIT DUE: {money(outstandingCredit)}
              </span>
            ) : originalCredit > 0 ? (
              <span className="px-2 py-1 rounded bg-[#ecfdf5] text-[#047857] font-mono text-xs font-bold">
                CREDIT SETTLED
              </span>
            ) : null}
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm bg-surface-container-low/50 p-3 rounded-lg">
          <div>
            <dt className="text-outline uppercase text-[11px]">Location</dt>
            <dd className="font-medium">{sale.store_name || sale.store_code || 'Central storage'}</dd>
          </div>
          <div>
            <dt className="text-outline uppercase text-[11px]">POS Worker / Cashier</dt>
            <dd className="font-medium">{sale.cashier_name || sale.cashier_username || '—'}</dd>
          </div>
          <div>
            <dt className="text-outline uppercase text-[11px]">Customer Name</dt>
            <dd className="font-medium">{sale.customer_name || 'Walk-in'}</dd>
          </div>
          <div>
            <dt className="text-outline uppercase text-[11px]">Customer Phone</dt>
            <dd className="font-mono">{sale.customer_phone || '—'}</dd>
          </div>
        </dl>

        {sale.notes ? <p className="text-on-surface-variant text-sm">{sale.notes}</p> : null}

        <div className="overflow-x-auto rounded-lg border border-outline-variant/20">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-container-low text-on-surface-variant">
              <tr>
                <th className="p-3">Item</th>
                <th className="p-3">SKU</th>
                <th className="p-3 text-right">Qty</th>
                <th className="p-3 text-right">Unit</th>
                <th className="p-3 text-right">Line</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t border-outline-variant/20">
                  <td className="p-3">
                    <span title={item.product_name || 'Item'} className="font-medium">
                      {truncateLabel(item.product_name || 'Item')}
                    </span>
                    <div className="text-[11px] text-on-surface-variant">
                      {item.variant_size} · {item.variant_color}
                    </div>
                  </td>
                  <td className="p-3 font-mono text-xs">{item.variant_sku}</td>
                  <td className="p-3 text-right font-mono">{item.quantity}</td>
                  <td className="p-3 text-right font-mono">{money(item.unit_price)}</td>
                  <td className="p-3 text-right font-mono font-semibold">{money(item.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="ml-auto max-w-sm space-y-1.5 text-sm bg-surface-container-low/40 p-4 rounded-xl border border-outline-variant/20">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span className="font-mono">{money(sale.subtotal)}</span>
          </div>
          <div className="flex justify-between text-amber-800">
            <span>
              Discount{sale.discount_name ? ` (${sale.discount_name})` : ''}
            </span>
            <span className="font-mono">-{money(sale.discount_amount)}</span>
          </div>
          <div className="flex justify-between">
            <span>Tax ({Number(sale.tax_rate_percent || 0)}%)</span>
            <span className="font-mono">{money(sale.tax_amount)}</span>
          </div>
          <div className="flex justify-between font-semibold border-t border-outline-variant/20 pt-2 text-base">
            <span>Total</span>
            <span className="font-mono">{money(sale.total_amount)}</span>
          </div>
          <div className="flex justify-between text-[#047857]">
            <span>Amount Paid</span>
            <span className="font-mono">{money(sale.amount_paid)}</span>
          </div>
          {originalCredit > 0 && (
            <>
              <div className="flex justify-between text-on-surface-variant">
                <span>Original Credit Issued</span>
                <span className="font-mono">{money(sale.credit_original_amount)}</span>
              </div>
              <div className="flex justify-between font-semibold text-error">
                <span>Remaining Balance on Credit</span>
                <span className="font-mono">{money(sale.amount_on_credit)}</span>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Credit Repayments Section */}
      {(originalCredit > 0 || creditPayments.length > 0) && (
        <section className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-lg space-y-space-md">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-headline-sm text-on-surface">Credit Repayments</h2>
              <p className="text-xs text-on-surface-variant">
                Customer phone: <span className="font-mono font-semibold">{sale.customer_phone || '—'}</span>
              </p>
            </div>
            <span className="font-mono text-sm font-bold text-on-surface">
              Remaining: {money(outstandingCredit)}
            </span>
          </div>

          {payError && <p className="rounded-lg bg-error-container p-3 text-sm text-on-error-container">{payError}</p>}
          {payNotice && <p className="rounded-lg bg-[#ecfdf5] p-3 text-sm text-[#047857]">{payNotice}</p>}

          {outstandingCredit > 0 && (
            <form onSubmit={recordPayment} className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-surface-container-low/50 p-3 rounded-lg">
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
                  className="h-10 flex-1 min-w-0 px-3 rounded-lg bg-surface-container-lowest font-mono"
                />
                <button
                  type="button"
                  onClick={() => setPayAmount(outstandingCredit.toFixed(2))}
                  className="h-10 px-3 rounded-lg bg-secondary-fixed text-on-secondary-fixed font-mono text-xs font-bold hover:opacity-90 cursor-pointer shrink-0"
                  title="Fill remaining credit balance"
                >
                  Max
                </button>
              </div>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Payment note / reference (optional)"
                className="h-10 px-3 rounded-lg bg-surface-container-lowest sm:col-span-2"
              />
              <button
                type="submit"
                disabled={payBusy}
                className="h-10 rounded-lg bg-primary text-on-primary font-semibold disabled:opacity-50 cursor-pointer"
              >
                {payBusy ? 'Recording…' : 'Record Repayment'}
              </button>
            </form>
          )}

          {creditPayments.length > 0 ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-container-low text-on-surface-variant">
                <tr>
                  <th className="p-2.5">Received At</th>
                  <th className="p-2.5">Worker</th>
                  <th className="p-2.5">Notes</th>
                  <th className="p-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {creditPayments.map((p) => (
                  <tr key={p.id} className="border-t border-outline-variant/20">
                    <td className="p-2.5 text-xs font-mono">
                      {p.received_at ? new Date(p.received_at).toLocaleString() : '—'}
                    </td>
                    <td className="p-2.5 text-xs">{p.received_by_name || p.cashier_name || '—'}</td>
                    <td className="p-2.5 text-xs text-on-surface-variant">{p.notes || '—'}</td>
                    <td className="p-2.5 text-right font-mono font-semibold text-[#047857]">{money(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-on-surface-variant">No credit repayments recorded for this receipt yet.</p>
          )}
        </section>
      )}
    </main>
  );
}
