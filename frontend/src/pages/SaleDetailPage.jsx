import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../api/client';
import { truncateLabel } from '../utils/truncateLabel';
import { formatApiError } from '../utils/apiError';
import formatMoney from '../utils/formatMoney';

function money(value) {
  return formatMoney(value);
}

function paymentLabel(t, method) {
  const keys = {
    CASH: 'sales.paymentCash',
    CARD: 'sales.paymentCard',
    MOBILE: 'sales.paymentMobile',
    CREDIT: 'sales.paymentCredit',
    MIXED: 'sales.paymentMixed',
  };
  return keys[method] ? t(keys[method]) : method;
}

function statusLabel(t, status) {
  const keys = {
    COMPLETED: 'sales.statusCompleted',
    VOIDED: 'sales.statusVoided',
    RETURNED: 'sales.statusReturned',
  };
  return keys[status] ? t(keys[status]) : status;
}

export default function SaleDetailPage() {
  const { t } = useTranslation();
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
    return <main className="p-space-lg text-on-surface-variant">{t('sales.loadingReceipt')}</main>;
  }
  if (isError || !sale) {
    return (
      <main className="p-space-lg space-y-3">
        <Link to="/backend/sales" className="text-secondary">{t('sales.backShort')}</Link>
        <p className="text-error">{t('sales.loadSaleFailed')}</p>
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
        setPayError(t('sales.amountRequired'));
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
      setPayNotice(t('sales.repayRecorded'));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sale', saleId] }),
        queryClient.invalidateQueries({ queryKey: ['sales'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-summary'] }),
      ]);
    } catch (err) {
      setPayError(formatApiError(err, t('sales.repayFailed')));
    } finally {
      setPayBusy(false);
    }
  }

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-5xl w-full mx-auto pb-24 md:pb-12 space-y-space-md">
      <Link to="/backend/sales" className="font-label-sm text-secondary hover:underline">{t('sales.back')}</Link>

      <section className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-lg space-y-space-md">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-label-sm uppercase text-outline">{t('common.receipt')}</p>
            <h1 className="font-headline-lg text-on-surface">{sale.receipt_number || sale.id}</h1>
            <p className="text-on-surface-variant">
              {sale.sold_at ? new Date(sale.sold_at).toLocaleString() : '—'} · {paymentLabel(t, sale.payment_method)} · {statusLabel(t, sale.status)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(sale.is_discounted || Number(sale.discount_amount) > 0) && (
              <span className="px-2 py-1 rounded bg-amber-100 text-amber-800 font-mono text-xs font-bold">
                {sale.discount_name ? t('sales.discountedNamed', { name: sale.discount_name }) : t('sales.discounted')}
              </span>
            )}
            {outstandingCredit > 0 ? (
              <span className="px-2 py-1 rounded bg-error-container text-on-error-container font-mono text-xs font-bold">
                {t('sales.creditDue', { amount: money(outstandingCredit) })}
              </span>
            ) : originalCredit > 0 ? (
              <span className="px-2 py-1 rounded bg-[#ecfdf5] text-[#047857] font-mono text-xs font-bold">
                {t('sales.creditSettled')}
              </span>
            ) : null}
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm bg-surface-container-low/50 p-3 rounded-lg">
          <div>
            <dt className="text-outline uppercase text-[11px]">{t('common.location')}</dt>
            <dd className="font-medium">{sale.store_name || sale.store_code || t('nav.centralStorage')}</dd>
          </div>
          <div>
            <dt className="text-outline uppercase text-[11px]">{t('sales.cashier')}</dt>
            <dd className="font-medium">{sale.cashier_name || sale.cashier_username || '—'}</dd>
          </div>
          <div>
            <dt className="text-outline uppercase text-[11px]">{t('sales.customerName')}</dt>
            <dd className="font-medium">{sale.customer_name || t('common.walkIn')}</dd>
          </div>
          <div>
            <dt className="text-outline uppercase text-[11px]">{t('sales.customerPhone')}</dt>
            <dd className="font-mono">{sale.customer_phone || '—'}</dd>
          </div>
        </dl>

        {sale.notes ? <p className="text-on-surface-variant text-sm">{sale.notes}</p> : null}

        <div className="overflow-x-auto rounded-lg border border-outline-variant/20">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-container-low text-on-surface-variant">
              <tr>
                <th className="p-3">{t('common.item')}</th>
                <th className="p-3">{t('common.sku')}</th>
                <th className="p-3 text-right">{t('common.qty')}</th>
                <th className="p-3 text-right">{t('common.unit')}</th>
                <th className="p-3 text-right">{t('common.line')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t border-outline-variant/20">
                  <td className="p-3">
                    <span title={item.product_name || t('common.item')} className="font-medium">
                      {truncateLabel(item.product_name || t('common.item'))}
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
            <span>{t('common.subtotal')}</span>
            <span className="font-mono">{money(sale.subtotal)}</span>
          </div>
          <div className="flex justify-between text-amber-800">
            <span>
              {sale.discount_name ? t('sales.discountNamed', { name: sale.discount_name }) : t('common.discount')}
            </span>
            <span className="font-mono">-{money(sale.discount_amount)}</span>
          </div>
          <div className="flex justify-between">
            <span>{t('sales.taxWithRate', { rate: Number(sale.tax_rate_percent || 0) })}</span>
            <span className="font-mono">{money(sale.tax_amount)}</span>
          </div>
          <div className="flex justify-between font-semibold border-t border-outline-variant/20 pt-2 text-base">
            <span>{t('common.total')}</span>
            <span className="font-mono">{money(sale.total_amount)}</span>
          </div>
          <div className="flex justify-between text-[#047857]">
            <span>{t('common.amountPaid')}</span>
            <span className="font-mono">{money(sale.amount_paid)}</span>
          </div>
          {originalCredit > 0 && (
            <>
              <div className="flex justify-between text-on-surface-variant">
                <span>{t('sales.originalCredit')}</span>
                <span className="font-mono">{money(sale.credit_original_amount)}</span>
              </div>
              <div className="flex justify-between font-semibold text-error">
                <span>{t('sales.remainingCredit')}</span>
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
              <h2 className="font-headline-sm text-on-surface">{t('sales.repayments')}</h2>
              <p className="text-xs text-on-surface-variant">
                {t('sales.customerPhoneValue', { phone: sale.customer_phone || '—' })}
              </p>
            </div>
            <span className="font-mono text-sm font-bold text-on-surface">
              {t('sales.remaining', { amount: money(outstandingCredit) })}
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
                  placeholder={t('sales.maxPlaceholder', { amount: outstandingCredit.toFixed(2) })}
                  className="h-10 flex-1 min-w-0 px-3 rounded-lg bg-surface-container-lowest font-mono"
                />
                <button
                  type="button"
                  onClick={() => setPayAmount(outstandingCredit.toFixed(2))}
                  className="h-10 px-3 rounded-lg bg-secondary-fixed text-on-secondary-fixed font-mono text-xs font-bold hover:opacity-90 cursor-pointer shrink-0"
                  title={t('sales.fillRemaining')}
                >
                  {t('common.max')}
                </button>
              </div>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder={t('sales.paymentNote')}
                className="h-10 px-3 rounded-lg bg-surface-container-lowest sm:col-span-2"
              />
              <button
                type="submit"
                disabled={payBusy}
                className="h-10 rounded-lg bg-primary text-on-primary font-semibold disabled:opacity-50 cursor-pointer"
              >
                {payBusy ? t('sales.recording') : t('sales.recordRepayment')}
              </button>
            </form>
          )}

          {creditPayments.length > 0 ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-container-low text-on-surface-variant">
                <tr>
                  <th className="p-2.5">{t('sales.receivedAt')}</th>
                  <th className="p-2.5">{t('common.worker')}</th>
                  <th className="p-2.5">{t('common.notes')}</th>
                  <th className="p-2.5 text-right">{t('common.amount')}</th>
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
            <p className="text-sm text-on-surface-variant">{t('sales.noRepayments')}</p>
          )}
        </section>
      )}
    </main>
  );
}
