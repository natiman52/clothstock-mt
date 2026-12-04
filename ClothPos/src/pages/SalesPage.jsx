import { Link } from 'react-router';
import { useOutletContext } from 'react-router';
import formatMoney from '../utils/formatMoney.js';

export default function SalesPage() {
  const { sales } = useOutletContext();
  return (
    <section className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 overflow-hidden">
      <div className="px-space-md py-space-sm border-b border-outline-variant/30">
        <h2 className="font-headline-sm">Sales</h2>
        <p className="font-body-sm text-on-surface-variant">Open a receipt for line items, tax, discounts, credit balance, and sync status.</p>
      </div>
      <div className="divide-y divide-outline-variant/20">
        {sales.map((sale) => {
          const creditDue = Number(sale.amountOnCredit || 0);
          return (
            <Link
              key={sale.id}
              to={`/sales/${sale.id}`}
              className="block p-space-md hover:bg-surface-container-low"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-headline-sm flex items-center gap-2 flex-wrap">
                    <span>{sale.receiptNumber}</span>
                    {Number(sale.discountAmount || 0) > 0 && (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                        DISC -{formatMoney(sale.discountAmount)}
                      </span>
                    )}
                    {creditDue > 0 && (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-error-container text-on-error-container font-bold">
                        CREDIT {formatMoney(creditDue)}
                      </span>
                    )}
                  </div>
                  <div className="font-label-sm text-outline">
                    {new Date(sale.soldAt).toLocaleString()} · {sale.paymentMethod} · {sale.itemCount} items
                    {sale.customerPhone ? ` · ${sale.customerPhone}` : ''}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono font-semibold">{formatMoney(sale.totalAmount)}</div>
                  <span
                    className={`font-label-sm text-[9px] px-1.5 py-0.5 rounded font-mono font-bold ${
                      sale.syncStatus === 'SYNCED'
                        ? 'bg-[#ecfdf5] text-[#047857]'
                        : 'bg-surface-container text-on-surface-variant'
                    }`}
                  >
                    {sale.syncStatus}
                  </span>
                </div>
              </div>
            </Link>
          );
        })}
        {!sales.length && (
          <p className="p-space-lg text-center text-on-surface-variant">No sales on this terminal yet.</p>
        )}
      </div>
    </section>
  );
}
