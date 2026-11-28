import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { pos } from '../api/pos';
import formatMoney from '../utils/formatMoney.js';

export default function SaleDetailPage() {
  const { saleId } = useParams();
  const [sale, setSale] = useState(null);
  const [error, setError] = useState('');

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
        <div>
          <p className="font-label-sm text-outline uppercase tracking-wider">Receipt</p>
          <h1 className="font-headline-md text-on-surface">{sale.receiptNumber}</h1>
          <p className="font-body-sm text-on-surface-variant">
            {new Date(sale.soldAt).toLocaleString()} · {sale.paymentMethod} · {sale.status}
          </p>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-body-sm">
          <div>
            <dt className="text-outline uppercase text-[11px]">Cashier</dt>
            <dd>{sale.cashierName || '—'}</dd>
          </div>
          <div>
            <dt className="text-outline uppercase text-[11px]">Customer</dt>
            <dd>{sale.customerName || 'Walk-in'}</dd>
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
                    {item.productName}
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
          <div className="flex justify-between"><span>Tendered</span><span className="font-mono">{formatMoney(sale.amountTendered)}</span></div>
          <div className="flex justify-between"><span>Change</span><span className="font-mono">{formatMoney(sale.changeDue)}</span></div>
          <div className="flex justify-between font-semibold text-on-surface pt-2 border-t border-outline-variant/20">
            <span>Total</span><span className="font-mono">{formatMoney(sale.totalAmount)}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
