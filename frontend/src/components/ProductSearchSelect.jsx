import { useEffect, useRef, useState } from 'react';
import apiClient from '../api/client';

export default function ProductSearchSelect({ value, onChange, required = false }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!value) {
      setSelected(null);
      return;
    }
    if (selected && String(selected.id) === String(value)) return;
    let cancelled = false;
    apiClient.get(`/api/products/${value}/`).then((product) => {
      if (!cancelled) {
        setSelected(product);
        setQuery(`${product.name} [${product.style_code || ''}]`);
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [value]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ search: query.trim(), is_active: 'true', page_size: '20' });
        const data = await apiClient.get(`/api/products/?${params}`);
        setResults(data?.results || (Array.isArray(data) ? data : []));
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, open]);

  useEffect(() => {
    function onDocClick(event) {
      if (!wrapRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  function choose(product) {
    setSelected(product);
    setQuery(`${product.name} [${product.style_code || ''}]`);
    setOpen(false);
    onChange(String(product.id), product);
  }

  return (
    <div ref={wrapRef} className="relative">
      <input
        type="search"
        required={required && !value}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          if (!event.target.value) onChange('');
        }}
        onFocus={() => setOpen(true)}
        placeholder="Search product name, style code, SKU…"
        className="w-full h-11 px-3 bg-surface-container-low rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-secondary shadow-sm"
      />
      {open && (
        <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-outline-variant/40 bg-surface-container-lowest shadow-lg">
          {loading && <li className="px-3 py-2 text-sm text-on-surface-variant">Searching…</li>}
          {!loading && results.length === 0 && (
            <li className="px-3 py-2 text-sm text-on-surface-variant">No matching products.</li>
          )}
          {results.map((product) => (
            <li key={product.id}>
              <button
                type="button"
                onClick={() => choose(product)}
                className="flex w-full flex-col items-start px-3 py-2 text-left hover:bg-surface-container-low"
              >
                <span className="font-semibold text-on-surface">{product.name}</span>
                <span className="font-mono text-[11px] text-on-surface-variant">
                  {product.style_code}
                  {product.variants?.[0]?.sku ? ` · ${product.variants[0].sku}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
