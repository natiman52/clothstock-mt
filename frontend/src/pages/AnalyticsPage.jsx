import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useStore } from '../context';
import apiClient from '../api/client';
import formatMoney from '../utils/formatMoney';
import RevenueTrendChart from '../components/charts/RevenueTrendChart';
import ActionDonutChart from '../components/charts/ActionDonutChart';
import TopProductsChart from '../components/charts/TopProductsChart';

const ACTION_FALLBACKS = [
  { reason: 'SALE', count: 0, units_impact: 0, monetary_impact: 0, icon: 'shopping_cart', badge_class: 'bg-error-container text-on-error-container' },
  { reason: 'RETURN', count: 0, units_impact: 0, monetary_impact: 0, icon: 'assignment_return', badge_class: 'bg-amber-100 text-amber-800' },
  { reason: 'RESTOCK', count: 0, units_impact: 0, monetary_impact: null, icon: 'add_circle', badge_class: 'bg-[#ecfdf5] text-[#047857]' },
  { reason: 'SHRINKAGE', count: 0, units_impact: 0, monetary_impact: null, icon: 'remove_circle', badge_class: 'bg-error-container text-on-error-container' },
  { reason: 'STOCKTAKE', count: 0, units_impact: 0, monetary_impact: null, icon: 'fact_check', badge_class: 'bg-secondary-fixed text-on-secondary-fixed' },
  { reason: 'TRANSFER', count: 0, units_impact: 0, monetary_impact: null, icon: 'local_shipping', badge_class: 'bg-primary-fixed text-on-primary-fixed' },
];

export default function AnalyticsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeStore, activeStoreObj, setActiveStore } = useStore();
  const [dateRange, setDateRange] = useState('7d');

  // Fetch store-scoped KPI analytics computed from immutable StockLedgerEntry
  const { data: analyticsData, isLoading, refetch } = useQuery({
    queryKey: ['analytics-summary', activeStore, dateRange],
    queryFn: () => apiClient.get(`/api/analytics/summary/?range=${dateRange}`).catch(() => null),
  });

  const kpis = analyticsData?.kpis || {
    total_revenue: 0.0,
    gross_revenue: 0.0,
    units_sold: 0,
    units_returned: 0,
    net_units_sold: 0,
    refunds_value: 0.0,
    avg_price: 0.0,
    cogs: 0.0,
    gross_profit: 0.0,
    profit_margin_pct: 0.0,
    total_ledger_actions: 0,
    units_restocked: 0,
    units_deducted: 0,
    stocktake_variances: 0,
    transfers_units: 0,
    valuation: 0.0,
    total_stock_units: 0,
    active_styles_count: 0,
    negative_skus_count: 0,
    sales_subtotal: 0.0,
    net_sales_ex_tax: 0.0,
    total_discounts: 0.0,
    discounted_sales_count: 0,
    tax_collected: 0.0,
    credit_issued: 0.0,
    credit_outstanding: 0.0,
    credit_repaid: 0.0,
    credit_sales_count: 0,
    credit_outstanding_count: 0,
    cash_collected: 0.0,
    ticket_total: 0.0,
  };

  const actionsSummary = (analyticsData?.actions_summary || ACTION_FALLBACKS).map((act) => ({
    ...act,
    label: t(`analytics.reason.${act.reason}`, { defaultValue: act.label }),
  }));

  const topProducts = analyticsData?.top_products || [];
  const topDiscounts = analyticsData?.top_discounts || [];
  const creditByVariant = analyticsData?.credit_by_variant || [];
  const timeline = analyticsData?.timeline || [];
  const storeBreakdown = analyticsData?.store_breakdown || [];
  const edgeTelemetry = analyticsData?.edge_telemetry || [];

  const formatCurrency = (val) => formatMoney(val);

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-7xl w-full mx-auto pb-24 md:pb-12 space-y-space-md">
      {/* Active Store Scope Ribbon */}
      <div className="flex items-center justify-between gap-space-xs flex-wrap bg-surface-container-lowest p-2.5 sm:px-4 rounded-xl border border-outline-variant/30">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-primary">
            {activeStore === 'storage' ? 'warehouse' : 'storefront'}
          </span>
          <span className="font-label-md text-label-md text-on-surface font-semibold">
            {t('analytics.scope')} <span className="text-primary">{activeStoreObj.name}</span>
          </span>
          {activeStore !== 'all' && (
            <span className="px-1.5 py-0.5 rounded bg-primary text-on-primary font-mono text-[10px] font-bold">
              {t('analytics.filtered')}
            </span>
          )}
          <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-secondary-fixed text-on-secondary-fixed font-mono text-[10px] font-bold">
            {t('analytics.audited')}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {activeStore !== 'all' && (
            <button
              type="button"
              onClick={() => setActiveStore('all')}
              className="text-[11px] font-label-sm text-on-surface-variant hover:text-primary transition-colors underline cursor-pointer"
            >
              {t('analytics.resetStores')}
            </button>
          )}
          <div className="relative inline-flex items-center">
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value)}
              className="appearance-none bg-surface-container-low text-on-surface font-label-md text-label-md py-1 pl-2.5 pr-7 rounded-lg shadow-xs focus:outline-none cursor-pointer border border-outline-variant/30 text-[12px]"
            >
              <option value="7d">{t('analytics.range7d')}</option>
              <option value="30d">{t('analytics.range30d')}</option>
              <option value="mtd">{t('analytics.rangeMtd')}</option>
              <option value="yesterday">{t('analytics.rangeYesterday')}</option>
              <option value="all">{t('analytics.rangeAll')}</option>
            </select>
            <span className="material-symbols-outlined text-[15px] text-on-surface-variant absolute right-1.5 pointer-events-none">
              calendar_today
            </span>
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            className="p-1 rounded bg-surface-container hover:bg-surface-container-high text-on-surface cursor-pointer"
            title={t('analytics.refresh')}
          >
            <span className="material-symbols-outlined text-[16px]">refresh</span>
          </button>
        </div>
      </div>

      {/* Operational Alert */}
      {kpis.negative_skus_count > 0 && (
        <div className="bg-error-container text-on-error-container rounded-xl p-space-md shadow-sm flex items-start gap-space-sm">
          <span className="material-symbols-outlined text-[20px] text-error mt-0.5 shrink-0" style={{ fontVariationSettings: "'FILL' 1" }}>
            warning
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-space-xs">
              <span className="font-label-sm text-label-sm font-bold uppercase tracking-wider">
                {t('analytics.alertTitle')}
              </span>
              <span className="font-label-sm text-[10px] font-mono font-bold bg-error text-on-error px-1.5 py-0.5 rounded">
                {t('analytics.requiresAudit')}
              </span>
            </div>
            <p className="font-body-md text-body-sm sm:text-body-md mt-0.5 text-on-error-container">
              {t('analytics.negativeVariants', { count: kpis.negative_skus_count, store: activeStoreObj.name })}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/backend/inventory')}
            className="px-2.5 py-1 rounded bg-error text-on-error font-label-sm text-[11px] font-semibold shrink-0 cursor-pointer"
          >
            {t('analytics.adjustStock')}
          </button>
        </div>
      )}

      {/* ── 1. Top Business KPIs Grid ────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-sm">
        {/* Net Revenue */}
        <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between border border-outline-variant/30">
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('analytics.netRevenue')}</span>
            <span className="material-symbols-outlined text-primary text-[20px]">payments</span>
          </div>
          <div className="mt-2">
            <span className="font-headline-lg text-headline-sm sm:text-headline-lg font-bold font-mono text-on-surface tracking-tight">
              {isLoading ? '…' : formatCurrency(kpis.total_revenue)}
            </span>
            <div className="flex items-center justify-between text-[11px] text-on-surface-variant mt-1 font-mono">
              <span>{t('analytics.gross', { amount: formatCurrency(kpis.gross_revenue) })}</span>
              {kpis.refunds_value > 0 && (
                <span className="text-amber-800 font-bold">{t('analytics.refund', { amount: formatCurrency(kpis.refunds_value) })}</span>
              )}
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-outline-variant/20 flex items-center justify-between font-label-sm text-[10px] font-mono text-outline">
            <span>{t('analytics.avgSale', { amount: formatCurrency(kpis.avg_price) })}</span>
            <span>{t('analytics.netUnits', { count: kpis.net_units_sold })}</span>
          </div>
        </div>

        {/* Gross Profit & Margin */}
        <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between border border-outline-variant/30">
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('analytics.grossProfit')}</span>
            <span className="material-symbols-outlined text-[#047857] text-[20px]">trending_up</span>
          </div>
          <div className="mt-2">
            <span className="font-headline-lg text-headline-sm sm:text-headline-lg font-bold font-mono text-[#047857] tracking-tight">
              {isLoading ? '…' : formatCurrency(kpis.gross_profit)}
            </span>
            <div className="flex items-center justify-between text-[11px] text-on-surface-variant mt-1 font-mono">
              <span>{t('analytics.cogs', { amount: formatCurrency(kpis.cogs) })}</span>
              <span className="font-bold text-[#047857]">{t('analytics.margin', { value: kpis.profit_margin_pct })}</span>
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-outline-variant/20 font-label-sm text-[10px] font-mono text-outline">
            {t('analytics.costNote')}
          </div>
        </div>

        {/* Inventory Valuation */}
        <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between border border-outline-variant/30">
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('analytics.valuation')}</span>
            <span className="material-symbols-outlined text-secondary text-[20px]">inventory_2</span>
          </div>
          <div className="mt-2">
            <span className="font-headline-lg text-headline-sm sm:text-headline-lg font-bold font-mono text-on-surface tracking-tight">
              {isLoading ? '…' : formatCurrency(kpis.valuation)}
            </span>
            <div className="flex items-center justify-between text-[11px] text-on-surface-variant mt-1 font-mono">
              <span>{t('analytics.unitsOnHand', { count: kpis.total_stock_units })}</span>
              <span>{t('analytics.styles', { count: kpis.active_styles_count })}</span>
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-outline-variant/20 flex items-center justify-between font-label-sm text-[10px] font-mono text-outline">
            <span>{t('analytics.physicalBalance')}</span>
            <span className={kpis.negative_skus_count > 0 ? 'text-error font-bold' : 'text-[#047857]'}>
              {t('analytics.discrepancies', { count: kpis.negative_skus_count })}
            </span>
          </div>
        </div>

        {/* Ledger Audited Actions Count */}
        <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between border border-outline-variant/30">
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('analytics.ledgerActions')}</span>
            <span className="material-symbols-outlined text-primary text-[20px]">receipt_long</span>
          </div>
          <div className="mt-2">
            <span className="font-headline-lg text-headline-sm sm:text-headline-lg font-bold font-mono text-on-surface tracking-tight">
              {isLoading ? '…' : kpis.total_ledger_actions}
            </span>
            <div className="flex items-center justify-between text-[11px] text-on-surface-variant mt-1 font-mono">
              <span>{t('analytics.restocked', { count: kpis.units_restocked })}</span>
              <span className="text-amber-800">{t('analytics.returns', { count: kpis.units_returned })}</span>
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-outline-variant/20 flex items-center justify-between font-label-sm text-[10px] font-mono text-outline">
            <span>{t('analytics.transferred', { count: kpis.transfers_units })}</span>
            <span>{t('analytics.reconciled', { count: kpis.stocktake_variances })}</span>
          </div>
        </div>
      </div>

      {/* ── 1b. Sales Discounts, Tax & Credit Breakdown ─────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-sm">
        {/* Total Discounts */}
        <Link
          to="/backend/discounts"
          className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between border border-outline-variant/30 hover:border-primary/40 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('analytics.totalDiscounts')}</span>
            <span className="material-symbols-outlined text-amber-700 text-[20px]">sell</span>
          </div>
          <div className="mt-2">
            <span className="font-headline-lg text-headline-sm sm:text-headline-lg font-bold font-mono text-amber-800 tracking-tight">
              {isLoading ? '…' : formatCurrency(kpis.total_discounts)}
            </span>
            <div className="flex items-center justify-between text-[11px] text-on-surface-variant mt-1 font-mono">
              <span>{t('analytics.discountedSales', { count: kpis.discounted_sales_count || 0 })}</span>
              <span>{t('analytics.subtotal', { amount: formatCurrency(kpis.sales_subtotal) })}</span>
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-outline-variant/20 flex items-center justify-between font-label-sm text-[10px] font-mono text-outline">
            <span>{t('analytics.netExTax', { amount: formatCurrency(kpis.net_sales_ex_tax) })}</span>
            <span className="text-primary">{t('analytics.manageDiscounts')}</span>
          </div>
        </Link>

        {/* Tax Collected */}
        <Link
          to="/backend/settings"
          className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between border border-outline-variant/30 hover:border-primary/40 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('analytics.taxCollected')}</span>
            <span className="material-symbols-outlined text-secondary text-[20px]">percent</span>
          </div>
          <div className="mt-2">
            <span className="font-headline-lg text-headline-sm sm:text-headline-lg font-bold font-mono text-on-surface tracking-tight">
              {isLoading ? '…' : formatCurrency(kpis.tax_collected)}
            </span>
            <div className="flex items-center justify-between text-[11px] text-on-surface-variant mt-1 font-mono">
              <span>{t('analytics.ticketTotal', { amount: formatCurrency(kpis.ticket_total) })}</span>
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-outline-variant/20 flex items-center justify-between font-label-sm text-[10px] font-mono text-outline">
            <span>{t('analytics.taxSnapshot')}</span>
            <span className="text-primary">{t('analytics.taxSettings')}</span>
          </div>
        </Link>

        {/* Credit Issued */}
        <Link
          to="/backend/sales"
          className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between border border-outline-variant/30 hover:border-primary/40 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('analytics.creditIssued')}</span>
            <span className="material-symbols-outlined text-primary text-[20px]">credit_score</span>
          </div>
          <div className="mt-2">
            <span className="font-headline-lg text-headline-sm sm:text-headline-lg font-bold font-mono text-on-surface tracking-tight">
              {isLoading ? '…' : formatCurrency(kpis.credit_issued)}
            </span>
            <div className="flex items-center justify-between text-[11px] text-on-surface-variant mt-1 font-mono">
              <span>{t('analytics.creditReceipts', { count: kpis.credit_sales_count || 0 })}</span>
              <span className="text-[#047857]">{t('analytics.repaid', { amount: formatCurrency(kpis.credit_repaid) })}</span>
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-outline-variant/20 flex items-center justify-between font-label-sm text-[10px] font-mono text-outline">
            <span>{t('analytics.cashPaid', { amount: formatCurrency(kpis.cash_collected) })}</span>
            <span className="text-primary">{t('analytics.viewSales')}</span>
          </div>
        </Link>

        {/* Credit Outstanding */}
        <Link
          to="/backend/sales?has_credit=true"
          className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between border border-outline-variant/30 hover:border-error/40 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('analytics.creditOutstanding')}</span>
            <span className="material-symbols-outlined text-error text-[20px]">account_balance_wallet</span>
          </div>
          <div className="mt-2">
            <span className={`font-headline-lg text-headline-sm sm:text-headline-lg font-bold font-mono tracking-tight ${kpis.credit_outstanding > 0 ? 'text-error' : 'text-[#047857]'}`}>
              {isLoading ? '…' : formatCurrency(kpis.credit_outstanding)}
            </span>
            <div className="flex items-center justify-between text-[11px] text-on-surface-variant mt-1 font-mono">
              <span>{t('analytics.openReceivables', { count: kpis.credit_outstanding_count || 0 })}</span>
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-outline-variant/20 flex items-center justify-between font-label-sm text-[10px] font-mono text-outline">
            <span>{t('analytics.collectCredit')}</span>
            <span className="text-primary">{t('analytics.openCredit')}</span>
          </div>
        </Link>
      </div>

      {/* ── 2. Primary Charts Section ────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-md">
        {/* Revenue & Sales Trajectory Chart (7 Cols) */}
        <div className="lg:col-span-7">
          <RevenueTrendChart timeline={timeline} />
        </div>

        {/* Action Share Donut Chart (5 Cols) */}
        <div className="lg:col-span-5">
          <ActionDonutChart actions={actionsSummary} />
        </div>
      </div>

      {/* ── 3. Merchandise Velocity & Timeline Comparison ───────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-md">
        {/* Top Performing Styles Bar Chart (6 Cols) */}
        <div className="lg:col-span-6">
          <TopProductsChart topProducts={topProducts} />
        </div>

        {/* Activity Timeline Breakdown (6 Cols) */}
        <div className="lg:col-span-6 bg-surface-container-lowest rounded-xl p-space-md sm:p-space-lg shadow-sm border border-outline-variant/30 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-outline-variant/20 pb-2">
              <div>
                <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                  {t('analytics.timelineKicker')}
                </span>
                <h3 className="font-headline-sm text-headline-sm text-on-surface">{t('analytics.dailyActivity')}</h3>
              </div>
              <span className="font-label-sm text-[10px] font-mono text-outline">{t('analytics.last7')}</span>
            </div>

            {/* Timeline bars */}
            <div className="mt-space-md space-y-space-sm">
              {timeline.map((day) => {
                const totalDayVolume = day.sales + day.returns + day.adjustments + day.transfers;
                return (
                  <div key={day.full_date} className="space-y-1">
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="font-semibold text-on-surface">{day.date}</span>
                      <div className="flex items-center gap-3">
                        {day.sales > 0 && <span className="text-error font-bold">{t('analytics.sold', { count: day.sales })}</span>}
                        {day.returns > 0 && <span className="text-amber-800">{t('analytics.ret', { count: day.returns })}</span>}
                        {day.adjustments > 0 && <span className="text-[#047857]">{t('analytics.adj', { count: day.adjustments })}</span>}
                        {totalDayVolume === 0 && <span className="text-outline">{t('analytics.noMutations')}</span>}
                      </div>
                    </div>
                    <div className="w-full bg-surface-container-high h-2.5 rounded-full overflow-hidden flex">
                      {day.sales > 0 && (
                        <div
                          className="bg-error h-full"
                          style={{ width: `${Math.min(100, (day.sales / (totalDayVolume || 1)) * 100)}%` }}
                          title={t('analytics.salesTitle', { count: day.sales })}
                        />
                      )}
                      {day.returns > 0 && (
                        <div
                          className="bg-amber-500 h-full"
                          style={{ width: `${Math.min(100, (day.returns / (totalDayVolume || 1)) * 100)}%` }}
                          title={t('analytics.returnsTitle', { count: day.returns })}
                        />
                      )}
                      {day.adjustments > 0 && (
                        <div
                          className="bg-[#10b981] h-full"
                          style={{ width: `${Math.min(100, (day.adjustments / (totalDayVolume || 1)) * 100)}%` }}
                          title={t('analytics.adjustmentsTitle', { count: day.adjustments })}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-space-md mt-space-md border-t border-outline-variant/20 flex items-center justify-between text-on-surface-variant font-label-sm text-[11px]">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-error" />
                <span>{t('analytics.sales')}</span>
              </div>
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span>{t('analytics.returnsLabel')}</span>
              </div>
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                <span>{t('analytics.restocks')}</span>
              </div>
            </div>
            <span className="font-mono">{t('analytics.totalActions', { count: kpis.total_ledger_actions })}</span>
          </div>
        </div>
      </div>

      {/* ── 4. Stock Ledger Action Matrix ────────────────────────────────────── */}
      <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/30 p-space-md sm:p-space-lg space-y-space-md">
        <div className="flex items-center justify-between border-b border-outline-variant/20 pb-2">
          <div>
            <h2 className="font-headline-sm text-body-lg text-on-surface font-semibold flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-[20px]">analytics</span>
              <span>{t('analytics.matrixTitle')}</span>
            </h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              {t('analytics.matrixHelp')}
            </p>
          </div>
          <Link
            to="/backend/ledger"
            className="text-primary font-label-sm text-label-sm hover:underline flex items-center gap-0.5"
          >
            <span>{t('analytics.auditTrail')}</span>
            <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-space-sm">
          {actionsSummary.map((act) => (
            <div
              key={act.reason}
              className="bg-surface-container-low p-3.5 rounded-xl border border-outline-variant/30 flex flex-col justify-between"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-on-surface-variant">{act.icon}</span>
                  <span className="font-body-md font-semibold text-on-surface text-[13px]">{act.label}</span>
                </div>
                <span className={`font-mono text-[9px] px-1.5 py-0.5 rounded font-bold ${act.badge_class}`}>
                  {t('analytics.events', { count: act.count })}
                </span>
              </div>

              <div className="mt-3 flex items-end justify-between font-mono">
                <div>
                  <span className="text-[10px] text-on-surface-variant block uppercase">{t('analytics.unitsDelta')}</span>
                  <span
                    className={`font-bold text-[16px] ${
                      act.units_impact > 0
                        ? 'text-[#047857]'
                        : act.units_impact < 0
                        ? 'text-error'
                        : 'text-on-surface'
                    }`}
                  >
                    {t('analytics.pcs', { count: `${act.units_impact > 0 ? '+' : ''}${act.units_impact}` })}
                  </span>
                </div>
                {act.monetary_impact !== null && (
                  <div className="text-right">
                    <span className="text-[10px] text-on-surface-variant block uppercase">{t('analytics.value')}</span>
                    <span className="font-bold text-on-surface text-[15px]">
                      {formatCurrency(Math.abs(act.monetary_impact))}
                    </span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── 5. Multi-Store Matrix & Edge Telemetry ──────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-space-md">
        {/* Store Comparison */}
        <div className="bg-surface-container-lowest rounded-xl p-space-md sm:p-space-lg shadow-sm border border-outline-variant/30 space-y-space-md">
          <div className="flex items-center justify-between border-b border-outline-variant/20 pb-2">
            <div>
              <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                {t('analytics.storeKicker')}
              </span>
              <h3 className="font-headline-sm text-headline-sm text-on-surface">{t('analytics.storeBreakdown')}</h3>
            </div>
            <span className="font-label-sm text-[10px] font-mono text-outline">{t('analytics.sellThrough')}</span>
          </div>

          <div className="space-y-space-sm">
            {storeBreakdown.map((st) => (
              <div key={st.id || st.name} className="space-y-1">
                <div className="flex items-center justify-between font-label-sm text-label-sm">
                  <span className="font-semibold text-on-surface truncate max-w-[150px]">
                    {st.name} {st.is_storage ? '📦' : ''}
                  </span>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="font-semibold text-on-surface">{formatCurrency(st.revenue)}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-secondary-fixed text-on-secondary-fixed">
                      {t('analytics.sellThroughValue', { value: st.sell_through_pct })}
                    </span>
                  </div>
                </div>
                <div className="w-full bg-surface-container-high h-2 rounded-full overflow-hidden">
                  <div className="bg-primary h-full rounded-full" style={{ width: `${st.sell_through_pct}%` }} />
                </div>
                <div className="flex items-center justify-between text-[10px] text-on-surface-variant font-mono">
                  <span>{t('analytics.stockUnits', { count: st.stock_units })}</span>
                  <span>{t('analytics.soldCount', { count: st.units_sold })}</span>
                </div>
              </div>
            ))}

            {storeBreakdown.length === 0 && (
              <div className="py-8 text-center text-on-surface-variant font-body-sm">
                {t('analytics.noStores')}
              </div>
            )}
          </div>
        </div>

        {/* Edge Node Sync Telemetry */}
        <div className="bg-surface-container-lowest rounded-xl p-space-md sm:p-space-lg shadow-sm border border-outline-variant/30 space-y-space-md">
          <div className="flex items-center justify-between border-b border-outline-variant/20 pb-2">
            <div>
              <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                {t('analytics.syncKicker')}
              </span>
              <h3 className="font-headline-sm text-headline-sm text-on-surface">{t('analytics.edgeTelemetry')}</h3>
            </div>
            <span className="font-label-sm text-[10px] font-mono text-outline">
              {t('analytics.nodes', { count: edgeTelemetry.length })}
            </span>
          </div>

          <div className="space-y-2">
            {edgeTelemetry.map((node) => (
              <div
                key={node.store_id || node.store_name}
                className="bg-surface-container-low p-2.5 rounded-lg flex items-center justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-label-md text-label-md font-semibold text-on-surface truncate">
                      {node.store_name}
                    </span>
                    <span
                      className={`font-label-sm text-[9px] px-1.5 py-0.5 rounded font-bold font-mono ${
                        node.status === 'ONLINE'
                          ? 'bg-[#ecfdf5] text-[#047857]'
                          : 'bg-error-container text-on-error-container'
                      }`}
                    >
                      {node.status === 'ONLINE' ? t('analytics.online') : t('analytics.offline')}
                    </span>
                  </div>
                  <div className="font-label-sm text-[10px] text-on-surface-variant mt-0.5 font-mono">
                    {t('analytics.pending', { count: node.pending_events })} •{' '}
                    {node.last_synced_at ? new Date(node.last_synced_at).toLocaleTimeString() : t('analytics.upToDate')}
                  </div>
                </div>
                <span
                  className={`material-symbols-outlined text-[18px] ${
                    node.status === 'ONLINE' ? 'text-[#047857]' : 'text-error'
                  }`}
                >
                  {node.status === 'ONLINE' ? 'done_all' : 'error'}
                </span>
              </div>
            ))}

            {edgeTelemetry.length === 0 && (
              <div className="py-8 text-center text-on-surface-variant font-body-sm">
                {t('analytics.noTerminals')}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── 6. Discounts & Variant Credit Exposure ──────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-space-md">
        <div className="bg-surface-container-lowest rounded-xl p-space-md sm:p-space-lg shadow-sm border border-outline-variant/30 space-y-space-sm">
          <div className="flex items-center justify-between border-b border-outline-variant/20 pb-2">
            <div>
              <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('analytics.promoKicker')}</span>
              <h3 className="font-headline-sm text-headline-sm text-on-surface">{t('analytics.topDiscounts')}</h3>
            </div>
            <Link to="/backend/discounts" className="text-primary font-label-sm hover:underline">{t('analytics.manage')}</Link>
          </div>
          {topDiscounts.length > 0 ? (
            <div className="divide-y divide-outline-variant/15 text-sm">
              {topDiscounts.map((d, idx) => (
                <div key={`${d.discount_id || d.name}-${idx}`} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-on-surface truncate">{d.name}</div>
                    <div className="text-[11px] text-outline font-mono">
                      {t('analytics.discountMeta', {
                        source: d.source,
                        by: d.created_by ? t('analytics.byUser', { name: d.created_by }) : '',
                        count: d.uses,
                      })}
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <div className="font-bold text-amber-800">-{formatCurrency(d.discount_total)}</div>
                    <div className="text-[11px] text-outline">{t('analytics.onSales', { amount: formatCurrency(d.sales_total) })}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-8 text-center text-on-surface-variant font-body-sm">
              {t('analytics.noDiscounts')}
            </p>
          )}
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-space-md sm:p-space-lg shadow-sm border border-outline-variant/30 space-y-space-sm">
          <div className="flex items-center justify-between border-b border-outline-variant/20 pb-2">
            <div>
              <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('analytics.receivablesKicker')}</span>
              <h3 className="font-headline-sm text-headline-sm text-on-surface">{t('analytics.creditVariants')}</h3>
            </div>
            <Link to="/backend/sales?has_credit=true" className="text-primary font-label-sm hover:underline">{t('analytics.viewCredit')}</Link>
          </div>
          {creditByVariant.length > 0 ? (
            <div className="divide-y divide-outline-variant/15 text-sm">
              {creditByVariant.map((v) => (
                <div key={v.variant_id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <Link to={`/backend/variants/${v.variant_id}`} className="font-mono font-semibold text-primary hover:underline">
                      {v.sku}
                    </Link>
                    <div className="text-[11px] text-on-surface-variant truncate">
                      {v.product_name} · {t('analytics.creditSaleCount', { count: v.sales_count })}
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <div className="font-bold text-on-surface">{formatCurrency(v.line_total)}</div>
                    <div className="text-[11px] text-outline">{t('analytics.pcs', { count: v.units })}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-8 text-center text-on-surface-variant font-body-sm">
              {t('analytics.noCredit')}
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
