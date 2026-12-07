import { useState } from 'react';
import { emptyVariantRow, optionKey } from './VariantRowsEditor';

const SUGGESTED_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

export function parseOptionList(value) {
  return [...new Set(
    String(value || '')
      .split(/[,;\n]+/)
      .map((token) => token.trim())
      .filter(Boolean),
  )];
}

export function generateMatrixRows(sizes, colors, defaults, existingRows = []) {
  const occupied = new Set(
    existingRows
      .filter((row) => String(row.size || '').trim() && String(row.color || '').trim())
      .map((row) => optionKey(row.size, row.color)),
  );
  const keep = existingRows.filter((row) => String(row.size || '').trim() && String(row.color || '').trim());
  let added = 0;
  let skipped = 0;
  const generated = [];
  sizes.forEach((size) => {
    colors.forEach((color) => {
      const key = optionKey(size, color);
      if (occupied.has(key)) {
        skipped += 1;
        return;
      }
      occupied.add(key);
      generated.push({
        ...emptyVariantRow(),
        size,
        color,
        price: defaults.price,
        cost: defaults.cost,
        initial_quantity: '',
      });
      added += 1;
    });
  });
  return { rows: [...keep, ...generated], added, skipped };
}

export default function VariantMatrixBuilder({ rows, onGenerate }) {
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState('');
  const [cost, setCost] = useState('');
  const [sizes, setSizes] = useState('S, M, L');
  const [colors, setColors] = useState('');
  const [notice, setNotice] = useState('');

  function toggleSize(size) {
    const current = parseOptionList(sizes);
    const next = current.includes(size)
      ? current.filter((item) => item !== size)
      : [...current, size];
    setSizes(next.join(', '));
  }

  function generate() {
    const sizeList = parseOptionList(sizes);
    const colorList = parseOptionList(colors);
    const priceNumber = Number(price);
    const costNumber = Number(cost);
    if (!Number.isFinite(priceNumber) || priceNumber < 0 || price === '') {
      setNotice('Enter a default retail price before generating rows.');
      return;
    }
    if (!Number.isFinite(costNumber) || costNumber < 0 || cost === '') {
      setNotice('Enter a default unit cost before generating rows.');
      return;
    }
    if (!sizeList.length || !colorList.length) {
      setNotice('Add at least one size and one color.');
      return;
    }
    const result = generateMatrixRows(
      sizeList,
      colorList,
      { price: priceNumber.toFixed(2), cost: costNumber.toFixed(2) },
      rows,
    );
    if (!result.added) {
      setNotice('Those size and color combinations are already in the table.');
      return;
    }
    onGenerate(result.rows);
    setNotice(
      result.skipped
        ? `Added ${result.added} rows. Skipped ${result.skipped} duplicate size/color pairs.`
        : `Added ${result.added} rows. Fill quantity only where you have stock; 0 is skipped.`,
    );
  }

  const selectedSizes = parseOptionList(sizes);

  return (
    <div className="rounded-lg border border-outline-variant/30 bg-surface-container-low/40 p-3 space-y-3">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center gap-1 text-sm font-semibold text-on-surface cursor-pointer"
      >
        <span className="material-symbols-outlined text-[18px]">{open ? 'expand_less' : 'grid_view'}</span>
        {open ? 'Hide size × color generator' : 'Optional: generate size × color matrix'}
      </button>
      {open && (
        <div className="space-y-3">
          <p className="text-[12px] text-on-surface-variant">
            Price and cost fill every generated row. Enter quantity only for SKUs you have in Central Storage. Leave others at 0 — they are skipped on save. Existing size/color pairs are kept.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold uppercase tracking-wider">
              Default retail price (ERN)
              <input
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                className="mt-1 w-full h-10 px-3 bg-surface-container-lowest rounded-lg font-mono"
              />
            </label>
            <label className="text-xs font-semibold uppercase tracking-wider">
              Default unit cost (ERN)
              <input
                type="number"
                min="0"
                step="0.01"
                value={cost}
                onChange={(event) => setCost(event.target.value)}
                className="mt-1 w-full h-10 px-3 bg-surface-container-lowest rounded-lg font-mono"
              />
            </label>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider mb-1">Sizes</p>
            <div className="flex flex-wrap gap-1 mb-2">
              {SUGGESTED_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => toggleSize(size)}
                  className={`h-8 px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    selectedSizes.includes(size)
                      ? 'bg-primary text-on-primary'
                      : 'border border-outline-variant/50 text-on-surface'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
            <input
              value={sizes}
              onChange={(event) => setSizes(event.target.value)}
              placeholder="S, M, L or 28, 30, 32"
              className="w-full h-10 px-3 bg-surface-container-lowest rounded-lg"
            />
          </div>
          <label className="text-xs font-semibold uppercase tracking-wider block">
            Colors
            <input
              value={colors}
              onChange={(event) => setColors(event.target.value)}
              placeholder="Black, White, Navy"
              className="mt-1 w-full h-10 px-3 bg-surface-container-lowest rounded-lg"
            />
          </label>
          {notice && <p className="text-sm text-on-surface-variant">{notice}</p>}
          <button
            type="button"
            onClick={generate}
            className="h-10 px-4 rounded-lg bg-secondary text-on-secondary font-semibold text-sm cursor-pointer"
          >
            Generate rows
          </button>
        </div>
      )}
    </div>
  );
}
