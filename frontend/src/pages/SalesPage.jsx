import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useStore } from '../context';
import apiClient from '../api/client';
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

export default function SalesPage() {
  const { t } = useTranslation();
  const { activeStore } = useStore();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [creditFilter, setCreditFilter] = useState(() =>
    searchParams.get('has_credit') === 'true' ? 'outstanding' : 'all',
  );
  const [discountedOnly, setDiscountedOnly] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['sales', activeStore, search],
    queryFn: () => {
      const params = new URLSearchParams({ ordering: '-sold_at' });
      if (search.trim()) params.set('search', search.trim());
      return apiClient.get(`/api/sales/?${params}`);
    },
  });

  const sales = useMemo(() => data?.results || (Array.isArray(data) ? data : []), [data]);
  const filtered = useMemo(() => {
    return sales.filter((sale) => {
      if (statusFilter !== 'all' && sale.status !== statusFilter) return false;
      if (paymentFilter !== 'all' && sale.payment_method !== paymentFilter) return false;
      if (creditFilter === 'outstanding' && Number(sale.amount_on_credit || 0) <= 0) return false;
      if (creditFilter === 'issued' && Number(sale.credit_original_amount || 0) <= 0) return false;
      if (discountedOnly && !sale.is_discounted && Number(sale.discount_amount || 0) <= 0) return false;
      return true;
    });
  }, [sales, statusFilter, paymentFilter, creditFilter, discountedOnly]);

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPaymentFilter('all');
    setCreditFilter('all');
    setDiscountedOnly(false);
  };

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-7xl w-full mx-auto pb-24 md:pb-12 space-y-space-md">
      <div className="bg-surface-container-lowest p-space-md sm:p-space-lg rounded-xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-space-md">
        <div>
          <p className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">{t('sales.kicker')}</p>
          <h1 className="font-headline-lg text-headline-sm sm:text-headline-lg text-on-surface tracking-tight mt-0.5">{t('sales.title')}</h1>
          <p className="font-body-md text-on-surface-variant mt-0.5">
            {t('sales.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          className="h-10 px-3 bg-surface-container hover:bg-surface-container-high rounded-lg text-on-surface cursor-pointer"
        >
          {t('common.refresh')}
        </button>
      </div>

      <div className="bg-surface-container-lowest p-space-sm sm:p-space-md rounded-xl shadow-sm flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t('sales.searchPlaceholder')}
          className="h-10 flex-1 min-w-[200px] px-3 rounded-lg bg-surface-container-low"
        />
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="h-10 px-3 rounded-lg bg-surface-container-low text-sm"
        >
          <option value="all">{t('common.allStatuses')}</option>
          <option value="COMPLETED">{t('sales.completed')}</option>
          <option value="VOIDED">{t('sales.voided')}</option>
          <option value="RETURNED">{t('sales.returned')}</option>
        </select>
        <select
          value={paymentFilter}
          onChange={(event) => setPaymentFilter(event.target.value)}
          className="h-10 px-3 rounded-lg bg-surface-container-low text-sm"
        >
          <option value="all">{t('sales.allPayments')}</option>
          <option value="CASH">{t('sales.cash')}</option>
          <option value="CARD">{t('sales.card')}</option>
          <option value="MOBILE">{t('sales.mobile')}</option>
          <option value="CREDIT">{t('sales.credit')}</option>
          <option value="MIXED">{t('sales.mixed')}</option>
        </select>
        <select
          value={creditFilter}
          onChange={(event) => setCreditFilter(event.target.value)}
          className="h-10 px-3 rounded-lg bg-surface-container-low text-sm"
        >
          <option value="all">{t('sales.allCredit')}</option>
          <option value="outstanding">{t('sales.outstandingCredit')}</option>
          <option value="issued">{t('sales.anyCredit')}</option>
        </select>
        <label className="inline-flex items-center gap-1.5 text-sm px-2 cursor-pointer">
          <input
            type="checkbox"
            checked={discountedOnly}
            onChange={(e) => setDiscountedOnly(e.target.checked)}
          />
          <span>{t('sales.discountedOnly')}</span>
        </label>
        {(search || statusFilter !== 'all' || paymentFilter !== 'all' || creditFilter !== 'all' || discountedOnly) && (
          <button type="button" onClick={resetFilters} className="text-xs text-error font-semibold px-2 cursor-pointer">
            {t('common.reset')}
          </button>
        )}
      </div>

      {isLoading && <p className="text-on-surface-variant">{t('sales.loading')}</p>}
      {isError && <p className="text-error">{t('sales.loadFailed')}</p>}

      <div className="bg-surface-container-lowest rounded-xl overflow-x-auto border border-outline-variant/30">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-container-low text-on-surface-variant">
            <tr>
              <th className="p-3">{t('common.receipt')}</th>
              <th className="p-3">{t('sales.sold')}</th>
              <th className="p-3">{t('common.customer')}</th>
              <th className="p-3">{t('common.location')}</th>
              <th className="p-3">{t('common.discount')}</th>
              <th className="p-3 text-right">{t('common.tax')}</th>
              <th className="p-3 text-right">{t('common.total')}</th>
              <th className="p-3 text-right">{t('sales.onCredit')}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((sale) => (
              <tr key={sale.id} className="border-t border-outline-variant/20 hover:bg-surface-container-low/60">
                <td className="p-3">
                  <Link to={`/backend/sales/${sale.id}`} className="font-semibold text-primary hover:underline">
                    {sale.receipt_number || sale.id}
                  </Link>
                  <div className="text-[11px] text-on-surface-variant">
                    {t('sales.itemMeta', {
                      count: sale.item_count || sale.items?.length || 0,
                      payment: paymentLabel(t, sale.payment_method),
                      status: statusLabel(t, sale.status),
                    })}
                  </div>
                </td>
                <td className="p-3 text-xs">{sale.sold_at ? new Date(sale.sold_at).toLocaleString() : '—'}</td>
                <td className="p-3 text-xs">
                  <div>{sale.customer_name || t('common.walkIn')}</div>
                  {sale.customer_phone && (
                    <div className="font-mono text-[11px] text-outline">{sale.customer_phone}</div>
                  )}
                </td>
                <td className="p-3 text-xs">{sale.store_name || sale.store_code || t('nav.centralStorage')}</td>
                <td className="p-3 text-xs">
                  {Number(sale.discount_amount) > 0 || sale.is_discounted ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-mono text-[11px]" title={sale.discount_name}>
                      {sale.discount_name || t('common.discount')} · -{money(sale.discount_amount)}
                    </span>
                  ) : '—'}
                </td>
                <td className="p-3 text-right font-mono text-xs">
                  {Number(sale.tax_amount) > 0 ? (
                    <span title={`${sale.tax_rate_percent || 0}%`}>{money(sale.tax_amount)}</span>
                  ) : '—'}
                </td>
                <td className="p-3 text-right font-mono font-semibold">{money(sale.total_amount)}</td>
                <td className="p-3 text-right font-mono">
                  {Number(sale.amount_on_credit) > 0 ? (
                    <span className="px-1.5 py-0.5 rounded bg-error-container text-on-error-container text-[11px] font-bold">
                      {money(sale.amount_on_credit)}
                    </span>
                  ) : Number(sale.credit_original_amount) > 0 ? (
                    <span className="text-[11px] text-[#047857] font-semibold">{t('common.paid')}</span>
                  ) : '—'}
                </td>
              </tr>
            ))}
            {!isLoading && filtered.length === 0 && (
              <tr>
                <td colSpan="8" className="p-6 text-center text-on-surface-variant">{t('sales.empty')}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
