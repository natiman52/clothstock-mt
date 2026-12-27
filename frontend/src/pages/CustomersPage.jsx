import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../api/client';
import { formatApiError } from '../utils/apiError';
import formatMoney from '../utils/formatMoney';

function money(value) {
  return formatMoney(value);
}

const STATUS_BADGE = {
  SETTLED: { labelKey: 'customers.settledUpper', cls: 'bg-[#ecfdf5] text-[#047857]' },
  PARTIAL: { labelKey: 'customers.partialUpper', cls: 'bg-amber-100 text-amber-800' },
  UNPAID:  { labelKey: 'customers.unpaidUpper',  cls: 'bg-error-container text-on-error-container' },
};

export default function CustomersPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('-balance');
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);

  // Quick repayment modal/drawer state per sale
  const [repaySaleId, setRepaySaleId] = useState(null);
  const [repayAmount, setRepayAmount] = useState('');
  const [repayNotes, setRepayNotes] = useState('');
  const [repayBusy, setRepayBusy] = useState(false);
  const [repayError, setRepayError] = useState('');
  const [repayNotice, setRepayNotice] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['customers', search, statusFilter, sortBy],
    queryFn: () => {
      const params = new URLSearchParams({ ordering: sortBy });
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      return apiClient.get(`/api/customers/?${params}`);
    },
  });

  const { data: detailData, isLoading: loadingDetail } = useQuery({
    queryKey: ['customer-detail', selectedCustomerId],
    queryFn: () => apiClient.get(`/api/customers/${selectedCustomerId}/`),
    enabled: Boolean(selectedCustomerId),
  });

  const customers = useMemo(
    () => data?.results || (Array.isArray(data) ? data : []),
    [data],
  );

  const summary = useMemo(() => {
    let totalIssued = 0;
    let totalRepaid = 0;
    let totalBalance = 0;
    let openCount = 0;
    for (const c of customers) {
      totalIssued += Number(c.total_credit_issued || 0);
      totalRepaid += Number(c.total_repaid || 0);
      const bal = Number(c.balance || 0);
      totalBalance += bal;
      if (bal > 0) openCount += 1;
    }
    return {
      totalCustomers: customers.length,
      openCount,
      totalIssued,
      totalRepaid,
      totalBalance,
    };
  }, [customers]);

  async function handleQuickRepay(event, sale) {
    event.preventDefault();
    setRepayBusy(true);
    setRepayError('');
    setRepayNotice('');
    try {
      const amount = Number(repayAmount);
      if (Number.isNaN(amount) || amount <= 0) {
        setRepayError(t('sales.amountRequired'));
        setRepayBusy(false);
        return;
      }
      await apiClient.post('/api/credit-payments/', {
        sale: sale.id,
        customer_phone: detailData?.phone || sale.customer_phone || '',
        amount,
        notes: repayNotes.trim(),
      });
      setRepaySaleId(null);
      setRepayAmount('');
      setRepayNotes('');
      setRepayNotice(t('customers.recordedPayment', { amount: money(amount), receipt: sale.receipt_number }));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['customer-detail', selectedCustomerId] }),
        queryClient.invalidateQueries({ queryKey: ['customers'] }),
        queryClient.invalidateQueries({ queryKey: ['sales'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-summary'] }),
      ]);
    } catch (err) {
      setRepayError(formatApiError(err, t('sales.repayFailed')));
    } finally {
      setRepayBusy(false);
    }
  }

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-7xl w-full mx-auto pb-24 md:pb-12 space-y-space-md">
      {/* Header */}
      <div className="bg-surface-container-lowest p-space-md sm:p-space-lg rounded-xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-space-md">
        <div>
          <p className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">
            {t('customers.kicker')}
          </p>
          <h1 className="font-headline-lg text-headline-sm sm:text-headline-lg text-on-surface tracking-tight mt-0.5">
            {t('customers.title')}
          </h1>
          <p className="font-body-md text-on-surface-variant mt-0.5">
            {t('customers.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          className="h-10 px-3 bg-surface-container hover:bg-surface-container-high rounded-lg text-on-surface cursor-pointer self-start md:self-auto"
        >
          {t('common.refresh')}
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-sm">
        <div className="bg-surface-container-lowest p-space-md rounded-xl border border-outline-variant/30 shadow-sm">
          <span className="font-label-sm text-on-surface-variant uppercase tracking-wider">{t('customers.kpiCustomers')}</span>
          <div className="font-headline-lg font-mono font-bold text-on-surface mt-1">
            {isLoading ? '…' : summary.totalCustomers}
          </div>
          <p className="text-xs text-outline font-mono mt-1">{t('customers.openBalance', { count: summary.openCount })}</p>
        </div>
        <div className="bg-surface-container-lowest p-space-md rounded-xl border border-outline-variant/30 shadow-sm">
          <span className="font-label-sm text-on-surface-variant uppercase tracking-wider">{t('customers.kpiIssued')}</span>
          <div className="font-headline-lg font-mono font-bold text-on-surface mt-1">
            {isLoading ? '…' : money(summary.totalIssued)}
          </div>
          <p className="text-xs text-outline font-mono mt-1">{t('customers.kpiIssuedHint')}</p>
        </div>
        <div className="bg-surface-container-lowest p-space-md rounded-xl border border-outline-variant/30 shadow-sm">
          <span className="font-label-sm text-on-surface-variant uppercase tracking-wider">{t('customers.kpiRepaid')}</span>
          <div className="font-headline-lg font-mono font-bold text-[#047857] mt-1">
            {isLoading ? '…' : money(summary.totalRepaid)}
          </div>
          <p className="text-xs text-outline font-mono mt-1">{t('customers.kpiRepaidHint')}</p>
        </div>
        <div className="bg-surface-container-lowest p-space-md rounded-xl border border-outline-variant/30 shadow-sm">
          <span className="font-label-sm text-on-surface-variant uppercase tracking-wider">{t('customers.kpiOutstanding')}</span>
          <div className={`font-headline-lg font-mono font-bold mt-1 ${summary.totalBalance > 0 ? 'text-error' : 'text-[#047857]'}`}>
            {isLoading ? '…' : money(summary.totalBalance)}
          </div>
          <p className="text-xs text-outline font-mono mt-1">{t('customers.kpiOutstandingHint')}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-surface-container-lowest p-space-sm sm:p-space-md rounded-xl shadow-sm flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('customers.searchPlaceholder')}
          className="h-10 flex-1 min-w-[200px] px-3 rounded-lg bg-surface-container-low"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 px-3 rounded-lg bg-surface-container-low text-sm"
        >
          <option value="all">{t('common.allStatuses')}</option>
          <option value="outstanding">{t('customers.outstandingFilter')}</option>
          <option value="unpaid">{t('customers.unpaid')}</option>
          <option value="partial">{t('customers.partial')}</option>
          <option value="settled">{t('customers.settled')}</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="h-10 px-3 rounded-lg bg-surface-container-low text-sm"
        >
          <option value="-balance">{t('customers.highestBalance')}</option>
          <option value="balance">{t('customers.lowestBalance')}</option>
          <option value="-updated_at">{t('customers.recentlyUpdated')}</option>
          <option value="name">{t('common.nameAsc')}</option>
        </select>
        {(search || statusFilter !== 'all' || sortBy !== '-balance') && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
              setSortBy('-balance');
            }}
            className="text-xs text-error font-semibold px-2 cursor-pointer"
          >
            {t('common.reset')}
          </button>
        )}
      </div>

      {isLoading && <p className="text-on-surface-variant">{t('customers.loading')}</p>}
      {isError && <p className="text-error">{t('customers.loadFailed')}</p>}

      {/* Customers Table */}
      <div className="bg-surface-container-lowest rounded-xl overflow-x-auto border border-outline-variant/30">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-container-low text-on-surface-variant">
            <tr>
              <th className="p-3">{t('common.customer')}</th>
              <th className="p-3">{t('customers.creditSales')}</th>
              <th className="p-3 text-right">{t('customers.creditIssued')}</th>
              <th className="p-3 text-right">{t('customers.repaid')}</th>
              <th className="p-3 text-right">{t('customers.outstanding')}</th>
              <th className="p-3">{t('common.status')}</th>
              <th className="p-3">{t('customers.lastCreditSale')}</th>
              <th className="p-3 text-right">{t('common.details')}</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((customer) => {
              const badge = STATUS_BADGE[customer.payment_status] || STATUS_BADGE.UNPAID;
              const bal = Number(customer.balance || 0);
              return (
                <tr
                  key={customer.id}
                  onClick={() => {
                    setSelectedCustomerId(customer.id);
                    setRepayError('');
                    setRepayNotice('');
                    setRepaySaleId(null);
                  }}
                  className="border-t border-outline-variant/20 hover:bg-surface-container-low/60 cursor-pointer"
                >
                  <td className="p-3">
                    <div className="font-semibold text-on-surface">{customer.name || t('common.unnamed')}</div>
                    <div className="font-mono text-xs text-outline">{customer.phone}</div>
                  </td>
                  <td className="p-3 font-mono text-xs">
                    {t('customers.openTotal', { open: customer.open_credit_sales_count || 0, total: customer.credit_sales_count || 0 })}
                  </td>
                  <td className="p-3 text-right font-mono">{money(customer.total_credit_issued)}</td>
                  <td className="p-3 text-right font-mono text-[#047857]">{money(customer.total_repaid)}</td>
                  <td className={`p-3 text-right font-mono font-bold ${bal > 0 ? 'text-error' : 'text-[#047857]'}`}>
                    {money(bal)}
                  </td>
                  <td className="p-3">
                    <span className={`font-mono text-[10px] px-2 py-0.5 rounded font-bold ${badge.cls}`}>
                      {t(badge.labelKey)}
                    </span>
                  </td>
                  <td className="p-3 text-xs text-on-surface-variant font-mono">
                    {customer.last_credit_at ? new Date(customer.last_credit_at).toLocaleDateString() : '—'}
                  </td>
                  <td className="p-3 text-right">
                    <span className="text-primary text-xs font-semibold hover:underline">{t('common.view')}</span>
                  </td>
                </tr>
              );
            })}
            {!isLoading && customers.length === 0 && (
              <tr>
                <td colSpan="8" className="p-8 text-center text-on-surface-variant">
                  {t('customers.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Customer Detail Drawer */}
      {selectedCustomerId && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-on-surface/40 backdrop-blur-xs"
          onClick={() => setSelectedCustomerId(null)}
        >
          <div
            className="w-full sm:max-w-2xl bg-surface-container-lowest h-full shadow-2xl flex flex-col overflow-y-auto p-space-lg space-y-space-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-outline-variant/20 pb-3">
              <div>
                <span className="font-label-sm text-secondary uppercase tracking-wider font-semibold">
                  {t('customers.profile')}
                </span>
                <h2 className="font-headline-md text-on-surface mt-0.5">
                  {detailData?.name || t('common.loading')}
                </h2>
                <p className="font-mono text-sm text-outline">{detailData?.phone}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomerId(null)}
                className="p-1.5 rounded-lg hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {loadingDetail && <p className="text-on-surface-variant">{t('customers.loadingHistory')}</p>}
            {repayError && <p className="rounded-lg bg-error-container p-3 text-sm text-on-error-container">{repayError}</p>}
            {repayNotice && <p className="rounded-lg bg-[#ecfdf5] p-3 text-sm text-[#047857]">{repayNotice}</p>}

            {detailData && (
              <>
                <div className="grid grid-cols-3 gap-2 bg-surface-container-low/50 p-3 rounded-xl text-sm">
                  <div>
                    <span className="text-[11px] uppercase text-outline block">{t('customers.creditIssued')}</span>
                    <span className="font-mono font-bold">{money(detailData.total_credit_issued)}</span>
                  </div>
                  <div>
                    <span className="text-[11px] uppercase text-outline block">{t('customers.repaid')}</span>
                    <span className="font-mono font-bold text-[#047857]">{money(detailData.total_repaid)}</span>
                  </div>
                  <div>
                    <span className="text-[11px] uppercase text-outline block">{t('customers.remainingBalance')}</span>
                    <span className={`font-mono font-bold ${Number(detailData.balance) > 0 ? 'text-error' : 'text-[#047857]'}`}>
                      {money(detailData.balance)}
                    </span>
                  </div>
                </div>

                {/* Credit Sales */}
                <div className="space-y-2">
                  <h3 className="font-headline-sm text-on-surface">
                    {t('customers.creditSalesCount', { count: detailData.sales?.length || 0 })}
                  </h3>
                  <div className="divide-y divide-outline-variant/20 border border-outline-variant/30 rounded-xl overflow-hidden">
                    {(detailData.sales || []).map((sale) => {
                      const remaining = Number(sale.amount_on_credit || 0);
                      const isRepayingThis = repaySaleId === sale.id;
                      return (
                        <div key={sale.id} className="p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <Link to={`/backend/sales/${sale.id}`} className="font-mono font-semibold text-primary hover:underline">
                                {sale.receipt_number || sale.id}
                              </Link>
                              <div className="text-xs text-outline">
                                {sale.sold_at ? new Date(sale.sold_at).toLocaleString() : '—'} · {sale.store_name || t('common.storage')} · {t('customers.cashier', { name: sale.cashier_name || sale.cashier_username || '—' })}
                              </div>
                            </div>
                            <div className="text-right font-mono text-xs space-y-0.5">
                              <div>{t('customers.totalPaid', { total: money(sale.total_amount), paid: money(sale.amount_paid) })}</div>
                              {remaining > 0 ? (
                                <div className="flex items-center justify-end gap-2">
                                  <span className="text-error font-bold">{t('customers.due', { amount: money(remaining) })}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRepaySaleId(isRepayingThis ? null : sale.id);
                                      setRepayAmount(remaining.toFixed(2));
                                      setRepayNotes('');
                                      setRepayError('');
                                    }}
                                    className="px-2 py-0.5 rounded bg-primary text-on-primary text-[11px] font-semibold cursor-pointer"
                                  >
                                    {isRepayingThis ? t('common.cancel') : t('common.collect')}
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[#047857] font-bold">{t('customers.settledUpper')}</span>
                              )}
                            </div>
                          </div>

                          {isRepayingThis && remaining > 0 && (
                            <form onSubmit={(e) => handleQuickRepay(e, sale)} className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-surface-container-low p-2.5 rounded-lg">
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  required
                                  min="0.01"
                                  max={remaining}
                                  step="0.01"
                                  value={repayAmount}
                                  onChange={(e) => setRepayAmount(e.target.value)}
                                  className="h-9 flex-1 min-w-0 px-2 rounded bg-surface-container-lowest font-mono text-sm"
                                />
                                <button
                                  type="button"
                                  onClick={() => setRepayAmount(remaining.toFixed(2))}
                                  className="h-9 px-2.5 rounded bg-secondary-fixed text-on-secondary-fixed font-mono text-xs font-bold cursor-pointer shrink-0"
                                >
                                  {t('common.max')}
                                </button>
                              </div>
                              <input
                                type="text"
                                value={repayNotes}
                                onChange={(e) => setRepayNotes(e.target.value)}
                                placeholder={t('common.optionalNote')}
                                className="h-9 px-2 rounded bg-surface-container-lowest text-sm sm:col-span-2"
                              />
                              <button
                                type="submit"
                                disabled={repayBusy}
                                className="h-9 rounded bg-primary text-on-primary font-semibold text-sm disabled:opacity-50 cursor-pointer"
                              >
                                {repayBusy ? t('common.saving') : t('common.record')}
                              </button>
                            </form>
                          )}
                        </div>
                      );
                    })}
                    {(detailData.sales || []).length === 0 && (
                      <p className="p-4 text-sm text-on-surface-variant text-center">{t('customers.noReceipts')}</p>
                    )}
                  </div>
                </div>

                {/* Repayment History */}
                <div className="space-y-2">
                  <h3 className="font-headline-sm text-on-surface">
                    {t('customers.repaymentHistory', { count: detailData.credit_payments?.length || 0 })}
                  </h3>
                  <div className="divide-y divide-outline-variant/20 border border-outline-variant/30 rounded-xl overflow-hidden text-sm">
                    {(detailData.credit_payments || []).map((payment) => (
                      <div key={payment.id} className="p-3 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono text-xs">
                            {payment.received_at ? new Date(payment.received_at).toLocaleString() : '—'}
                          </div>
                          <div className="text-xs text-outline">
                            {t('customers.byWorker', { name: payment.received_by_name || payment.cashier_name || '—' })}
                            {payment.notes ? ` · ${payment.notes}` : ''}
                          </div>
                        </div>
                        <span className="font-mono font-semibold text-[#047857]">{money(payment.amount)}</span>
                      </div>
                    ))}
                    {(detailData.credit_payments || []).length === 0 && (
                      <p className="p-4 text-sm text-on-surface-variant text-center">{t('customers.noRepayments')}</p>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
