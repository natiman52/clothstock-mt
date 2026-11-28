import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import apiClient from '../api/client';

function money(value) {
  const amount = Number(value || 0);
  return amount.toLocaleString(undefined, { style: 'currency', currency: 'USD' });
}

export default function SaleDetailPage() {
  const { saleId } = useParams();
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
        <Link to="/sales" className="text-secondary">← Sales</Link>
        <p className="text-error">Could not load this sale.</p>
      </main>
    );
  }

  const items = sale.items || [];

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-5xl w-full mx-auto pb-24 md:pb-12 space-y-space-md">
      <Link to="/sales" className="font-label-sm text-secondary">← Sales</Link>
      <section className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-lg space-y-space-md">
        <div>
          <p className="font-label-sm uppercase text-outline">Receipt</p>
          <h1 className="font-headline-lg text-on-surface">{sale.receipt_number || sale.id}</h1>
          <p className="text-on-surface-variant">
            {sale.sold_at ? new Date(sale.sold_at).toLocaleString() : '—'} · {sale.payment_method} · {sale.status}
          </p>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
          <div>
            <dt className="text-outline uppercase text-[11px]">Location</dt>
            <dd>{sale.store_name || sale.store_code || 'Central storage'}</dd>
          </div>
          <div>
            <dt className="text-outline uppercase text-[11px]">Cashier</dt>
            <dd>{sale.cashier_name || '—'}</dd>
          </div>
          <div>
            <dt className="text-outline uppercase text-[11px]">Customer</dt>
            <dd>{sale.customer_name || 'Walk-in'}</dd>
          </div>
        </dl>
        {sale.notes ? <p className="text-on-surface-variant">{sale.notes}</p> : null}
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
            {items.map((item) => (
              <tr key={item.id} className="border-t border-outline-variant/20">
                <td className="p-3">
                  {item.product_name || 'Item'}
                  <div className="text-[11px] text-on-surface-variant">
                    {item.variant_size} · {item.variant_color}
                  </div>
                </td>
                <td className="p-3 font-mono">{item.variant_sku}</td>
                <td className="p-3">{item.quantity}</td>
                <td className="p-3 text-right font-mono">{money(item.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="ml-auto max-w-xs space-y-1 text-sm">
          <div className="flex justify-between"><span>Subtotal</span><span className="font-mono">{money(sale.subtotal)}</span></div>
          <div className="flex justify-between"><span>Discount</span><span className="font-mono">{money(sale.discount_amount)}</span></div>
          <div className="flex justify-between"><span>Tax</span><span className="font-mono">{money(sale.tax_amount)}</span></div>
          <div className="flex justify-between font-semibold border-t border-outline-variant/20 pt-2">
            <span>Total</span><span className="font-mono">{money(sale.total_amount)}</span>
          </div>
        </div>
      </section>
    </main>
  );
}
