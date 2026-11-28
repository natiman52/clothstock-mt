import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useStore } from '../context';
import apiClient from '../api/client';

function money(value) {
  const amount = Number(value || 0);
  return amount.toLocaleString(undefined, { style: 'currency', currency: 'USD' });
}

export default function SalesPage() {
  const { activeStore } = useStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['sales', activeStore, search],
    queryFn: () => {
      const params = new URLSearchParams({ ordering: '-sold_at' });
      if (search.trim()) params.set('search', search.trim());
      return apiClient.get(`/api/sales/?${params}`);
    },
  });

  const sales = data?.results || (Array.isArray(data) ? data : []);
  const filtered = useMemo(
    () => sales.filter((sale) => statusFilter === 'all' || sale.status === statusFilter),
    [sales, statusFilter],
  );

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-7xl w-full mx-auto pb-24 md:pb-12 space-y-space-md">
      <div className="bg-surface-container-lowest p-space-md sm:p-space-lg rounded-xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-space-md">
        <div>
          <p className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">Commerce</p>
          <h1 className="font-headline-lg text-headline-sm sm:text-headline-lg text-on-surface tracking-tight mt-0.5">Sales</h1>
          <p className="font-body-md text-on-surface-variant mt-0.5">Receipts, line items, tender, and location for each completed sale.</p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          className="h-10 px-3 bg-surface-container hover:bg-surface-container-high rounded-lg text-on-surface"
        >
          Refresh
        </button>
      </div>

      <div className="bg-surface-container-lowest p-space-sm sm:p-space-md rounded-xl shadow-sm flex flex-wrap gap-2">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search receipt, cashier, customer..."
          className="h-10 flex-1 min-w-[200px] px-3 rounded-lg bg-surface-container-low"
        />
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="h-10 px-3 rounded-lg bg-surface-container-low"
        >
          <option value="all">All statuses</option>
          <option value="COMPLETED">Completed</option>
          <option value="VOIDED">Voided</option>
          <option value="RETURNED">Returned</option>
        </select>
      </div>

      {isLoading && <p className="text-on-surface-variant">Loading sales…</p>}
      {isError && <p className="text-error">Could not load sales.</p>}

      <div className="bg-surface-container-lowest rounded-xl overflow-hidden border border-outline-variant/30">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-container-low text-on-surface-variant">
            <tr>
              <th className="p-3">Receipt</th>
              <th className="p-3">Sold</th>
              <th className="p-3">Location</th>
              <th className="p-3">Payment</th>
              <th className="p-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((sale) => (
              <tr key={sale.id} className="border-t border-outline-variant/20 hover:bg-surface-container-low/60">
                <td className="p-3">
                  <Link to={`/sales/${sale.id}`} className="font-semibold text-primary">
                    {sale.receipt_number || sale.id}
                  </Link>
                  <div className="text-[11px] text-on-surface-variant">{sale.item_count || sale.items?.length || 0} items · {sale.status}</div>
                </td>
                <td className="p-3">{sale.sold_at ? new Date(sale.sold_at).toLocaleString() : '—'}</td>
                <td className="p-3">{sale.store_name || sale.store_code || 'Central storage'}</td>
                <td className="p-3">{sale.payment_method}</td>
                <td className="p-3 text-right font-mono">{money(sale.total_amount)}</td>
              </tr>
            ))}
            {!isLoading && filtered.length === 0 && (
              <tr>
                <td colSpan="5" className="p-6 text-center text-on-surface-variant">No sales found for this location.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
