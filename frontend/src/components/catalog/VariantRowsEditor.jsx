export function emptyVariantRow() {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    size: '',
    color: '',
    price: '',
    cost: '',
    sku: '',
    barcode: '',
    initial_quantity: 1,
  };
}

export function optionKey(size, color) {
  return `${String(size || '').trim().toLowerCase()}|${String(color || '').trim().toLowerCase()}`;
}

export function filledVariantRows(rows) {
  return rows.filter((row) => (
    String(row.size || '').trim()
    || String(row.color || '').trim()
    || String(row.sku || '').trim()
    || String(row.barcode || '').trim()
  ));
}

export function variantRowQuantity(row) {
  const raw = row?.initial_quantity;
  if (raw === '' || raw == null) return 0;
  return Number(raw);
}

export function stockedVariantRows(rows) {
  return filledVariantRows(rows).filter((row) => {
    const qty = variantRowQuantity(row);
    return Number.isInteger(qty) && qty >= 1;
  });
}

export function validateVariantRows(rows, existingKeys = []) {
  const activeRows = filledVariantRows(rows);
  if (!activeRows.length) {
    return 'Add at least one size and color. Enter stock of 1 or more on variants you have; quantity 0 is skipped.';
  }
  const seen = new Set(existingKeys.map((key) => String(key)));
  for (const row of activeRows) {
    const size = String(row.size || '').trim();
    const color = String(row.color || '').trim();
    const raw = row.initial_quantity;
    const qty = variantRowQuantity(row);
    if (!size || !color) {
      return 'Size and color are required for every variant.';
    }
    if (raw !== '' && raw != null && (!Number.isInteger(qty) || qty < 0)) {
      return 'Quantity must be a whole number of 0 or more. Rows with 0 stock are skipped.';
    }
    const key = optionKey(size, color);
    if (seen.has(key)) {
      return `A similar variant already exists for ${size} / ${color}. Size and color must be unique.`;
    }
    seen.add(key);
  }
  if (!stockedVariantRows(rows).length) {
    return 'Enter quantity of 1 or more on at least one variant. Rows with 0 or empty stock are not created.';
  }
  return '';
}

export function toVariantPayload(row) {
  const payload = {
    size: String(row.size || '').trim(),
    color: String(row.color || '').trim(),
    price: parseFloat(row.price) || 0,
    cost: parseFloat(row.cost) || 0,
    is_active: true,
    initial_quantity: Number(row.initial_quantity),
  };
  const sku = String(row.sku || '').trim().toUpperCase();
  const barcode = String(row.barcode || '').trim();
  if (sku) payload.sku = sku;
  if (barcode) payload.barcode = barcode;
  return payload;
}

const CELL = 'w-full h-10 px-2 bg-surface-container-low rounded-lg font-body-sm text-[13px] text-on-surface focus:outline-none focus:ring-1 focus:ring-secondary';

export default function VariantRowsEditor({ rows, onChange, existingKeys = [] }) {
  const updateRow = (key, patch) => {
    onChange(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border border-outline-variant/20">
        <table className="w-full min-w-[720px] text-left border-collapse">
          <thead className="bg-surface-container-low text-on-surface-variant font-label-sm text-[10px] uppercase tracking-wider">
            <tr>
              {['Size', 'Color', 'Price (ERN)', 'Cost (ERN)', 'Qty', 'SKU', 'Barcode', ''].map((label) => (
                <th key={label || 'actions'} className="py-2 px-2 font-semibold whitespace-nowrap">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/10">
            {rows.map((row) => {
              const dup = existingKeys.includes(optionKey(row.size, row.color))
                || rows.filter((other) => optionKey(other.size, other.color) === optionKey(row.size, row.color)
                  && row.size && row.color).length > 1;
              return (
                <tr key={row.key} className={dup ? 'bg-error-container/20' : ''}>
                  <td className="p-2">
                    <input className={CELL} value={row.size} placeholder="M" onChange={(e) => updateRow(row.key, { size: e.target.value })} />
                  </td>
                  <td className="p-2">
                    <input className={CELL} value={row.color} placeholder="Black" onChange={(e) => updateRow(row.key, { color: e.target.value })} />
                  </td>
                  <td className="p-2">
                    <input className={`${CELL} font-mono`} type="number" min="0" step="0.01" value={row.price} placeholder="0.00" onChange={(e) => updateRow(row.key, { price: e.target.value })} />
                  </td>
                  <td className="p-2">
                    <input className={`${CELL} font-mono`} type="number" min="0" step="0.01" value={row.cost} placeholder="0.00" onChange={(e) => updateRow(row.key, { cost: e.target.value })} />
                  </td>
                  <td className="p-2 w-24">
                    <input className={`${CELL} font-mono`} type="number" min="0" step="1" placeholder="0" value={row.initial_quantity} onChange={(e) => updateRow(row.key, { initial_quantity: e.target.value })} />
                  </td>
                  <td className="p-2">
                    <input className={`${CELL} font-mono`} value={row.sku} placeholder="Auto" onChange={(e) => updateRow(row.key, { sku: e.target.value.toUpperCase() })} />
                  </td>
                  <td className="p-2">
                    <input
                      className={`${CELL} font-mono`}
                      value={row.barcode}
                      placeholder="Auto / scan"
                      data-barcode-field="1"
                      data-row-key={row.key}
                      onChange={(e) => updateRow(row.key, { barcode: e.target.value })}
                    />
                  </td>
                  <td className="p-2">
                    <button
                      type="button"
                      disabled={rows.length <= 1}
                      onClick={() => onChange(rows.filter((item) => item.key !== row.key))}
                      className="h-10 w-10 rounded-lg text-error hover:bg-error-container/40 disabled:opacity-30 cursor-pointer"
                      aria-label="Remove variant row"
                    >
                      <span className="material-symbols-outlined text-[18px]">delete</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        onClick={() => onChange([...rows, emptyVariantRow()])}
        className="h-9 px-3 rounded-lg border border-outline-variant/50 text-sm font-semibold text-on-surface hover:bg-surface-container cursor-pointer inline-flex items-center gap-1"
      >
        <span className="material-symbols-outlined text-[16px]">add</span>
        Add size / color
      </button>
    </div>
  );
}
