import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import apiClient from '../../api/client';
import ShopProductCard from './ShopProductCard';
import {
  productInStock,
  productMatchesStore,
  productOptions,
  productPrice,
  productSearchText,
  shopHeaders,
} from './content';

export default function ShopCatalogPage() {
  const [params, setParams] = useSearchParams();
  const category = params.get('category') || 'all';
  const storeId = params.get('store') || 'all';
  const size = params.get('size') || 'all';
  const color = params.get('color') || 'all';
  const search = params.get('q') || '';
  const inStockOnly = params.get('stock') !== 'any';
  const sort = params.get('sort') || 'featured';
  const minPrice = params.get('min') || '';
  const maxPrice = params.get('max') || '';

  const { data: productsData, isLoading } = useQuery({
    queryKey: ['shop-products'],
    queryFn: () => apiClient.get('/api/products/?is_active=true&page_size=200', { headers: shopHeaders }),
  });
  const { data: storesData } = useQuery({
    queryKey: ['shop-stores'],
    queryFn: () => apiClient.get('/api/stores/?is_active=true', { headers: shopHeaders }),
  });

  const products = productsData?.results || (Array.isArray(productsData) ? productsData : []);
  const stores = (storesData?.results || (Array.isArray(storesData) ? storesData : [])).filter(
    (row) => row.is_active !== false,
  );

  const facets = useMemo(() => {
    const names = [];
    const sizes = [];
    const colors = [];
    products.forEach((row) => {
      if (row.category_name && !names.includes(row.category_name)) names.push(row.category_name);
      productOptions(row, 'size').forEach((value) => {
        if (!sizes.includes(value)) sizes.push(value);
      });
      productOptions(row, 'color').forEach((value) => {
        if (!colors.includes(value)) colors.push(value);
      });
    });
    return { names, sizes, colors };
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const min = Number(minPrice);
    const max = Number(maxPrice);
    const list = products.filter((row) => row.is_active !== false).filter((row) => {
      if (category !== 'all' && (row.category_name || '') !== category) return false;
      if (!productMatchesStore(row, storeId)) return false;
      if (inStockOnly && !productInStock(row)) return false;
      if (size !== 'all' && !productOptions(row, 'size').includes(size)) return false;
      if (color !== 'all' && !productOptions(row, 'color').includes(color)) return false;
      const price = productPrice(row);
      if (minPrice !== '' && Number.isFinite(min) && (price == null || price < min)) return false;
      if (maxPrice !== '' && Number.isFinite(max) && (price == null || price > max)) return false;
      if (q && !productSearchText(row).includes(q)) return false;
      return true;
    });
    return list.sort((a, b) => {
      if (sort === 'price-asc') return (productPrice(a) || 0) - (productPrice(b) || 0);
      if (sort === 'price-desc') return (productPrice(b) || 0) - (productPrice(a) || 0);
      if (sort === 'name') return String(a.name).localeCompare(String(b.name));
      return 0;
    });
  }, [products, category, storeId, size, color, search, inStockOnly, sort, minPrice, maxPrice]);

  function patchParams(updates) {
    const next = new URLSearchParams(params);
    Object.entries(updates).forEach(([key, value]) => {
      if (value == null || value === '' || value === 'all' || (key === 'stock' && value === 'in')) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    });
    setParams(next);
  }

  function resetFilters() {
    setParams({});
  }

  const activeCount = [
    category !== 'all',
    storeId !== 'all',
    size !== 'all',
    color !== 'all',
    search.trim(),
    !inStockOnly,
    minPrice,
    maxPrice,
    sort !== 'featured',
  ].filter(Boolean).length;

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-page-margin md:px-gutter-xl py-gutter-lg md:py-section flex flex-col gap-gutter-lg">
      <div className="flex flex-col gap-gutter-md">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h1 className="shop-headline text-shop-on-surface">Shop</h1>
            <p className="text-[14px] text-shop-on-surface-variant">Search by name, SKU, size, color, or store.</p>
          </div>
          <span className="font-mono text-[14px] text-shop-on-surface-variant tabular-nums">{filtered.length} items</span>
        </div>

        <form
          className="flex flex-col md:flex-row gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            patchParams({ q: String(form.get('q') || '').trim() });
          }}
        >
          <label className="relative flex-1">
            <span className="material-symbols-outlined text-shop-on-surface-variant text-[18px] absolute left-3 top-1/2 -translate-y-1/2">search</span>
            <input
              name="q"
              defaultValue={search}
              key={search}
              placeholder="Search styles, SKU, size, color…"
              className="w-full h-12 pl-10 pr-4 rounded-full bg-shop-surface-lowest border border-shop-outline-variant text-[15px]"
            />
          </label>
          <select
            value={storeId}
            onChange={(event) => patchParams({ store: event.target.value })}
            className="h-12 px-4 rounded-full bg-shop-surface-lowest border border-shop-outline-variant shop-label text-[13px] md:w-56"
            aria-label="Filter by store"
          >
            <option value="all">All stores</option>
            {stores.map((store) => (
              <option key={store.id} value={store.id}>{store.name}</option>
            ))}
          </select>
          <button type="submit" className="h-12 px-6 rounded-full bg-shop-primary text-shop-on-primary shop-label text-[14px]">
            Search
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-xl items-start">
        <aside className="md:col-span-3 bg-shop-surface-low border border-shop-outline-variant rounded p-gutter-lg flex flex-col gap-gutter-lg">
          <div className="flex items-center justify-between">
            <h2 className="shop-title text-[15px]">Filters</h2>
            {activeCount > 0 && (
              <button type="button" className="shop-label text-[11px] text-shop-primary hover:underline" onClick={resetFilters}>
                Reset
              </button>
            )}
          </div>

          <FilterGroup label="Category">
            {['all', ...facets.names].map((name) => (
              <Chip key={name} active={category === name} onClick={() => patchParams({ category: name })}>
                {name === 'all' ? 'All goods' : name}
              </Chip>
            ))}
          </FilterGroup>

          <FilterGroup label="Size">
            {['all', ...facets.sizes].map((name) => (
              <Chip key={name} active={size === name} onClick={() => patchParams({ size: name })}>
                {name === 'all' ? 'Any' : name}
              </Chip>
            ))}
          </FilterGroup>

          <FilterGroup label="Color">
            {['all', ...facets.colors].map((name) => (
              <Chip key={name} active={color === name} onClick={() => patchParams({ color: name })}>
                {name === 'all' ? 'Any' : name}
              </Chip>
            ))}
          </FilterGroup>

          <div className="grid grid-cols-2 gap-2">
            <label className="text-[12px] shop-label">
              Min ERN
              <input
                type="number"
                min="0"
                value={minPrice}
                onChange={(event) => patchParams({ min: event.target.value })}
                className="mt-1 w-full h-10 px-2 rounded bg-shop-surface-lowest border border-shop-outline-variant font-mono text-[13px]"
              />
            </label>
            <label className="text-[12px] shop-label">
              Max ERN
              <input
                type="number"
                min="0"
                value={maxPrice}
                onChange={(event) => patchParams({ max: event.target.value })}
                className="mt-1 w-full h-10 px-2 rounded bg-shop-surface-lowest border border-shop-outline-variant font-mono text-[13px]"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-[14px]">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(event) => patchParams({ stock: event.target.checked ? 'in' : 'any' })}
              className="rounded border-shop-outline"
            />
            In stock only
          </label>
        </aside>

        <div className="md:col-span-9 flex flex-col gap-gutter-lg">
          <div className="flex items-center justify-between gap-gutter-md flex-wrap">
            <div className="flex flex-wrap gap-2">
              {category !== 'all' && <ActiveChip label={category} onClear={() => patchParams({ category: 'all' })} />}
              {storeId !== 'all' && (
                <ActiveChip
                  label={stores.find((row) => String(row.id) === String(storeId))?.name || 'Store'}
                  onClear={() => patchParams({ store: 'all' })}
                />
              )}
              {size !== 'all' && <ActiveChip label={`Size ${size}`} onClear={() => patchParams({ size: 'all' })} />}
              {color !== 'all' && <ActiveChip label={color} onClear={() => patchParams({ color: 'all' })} />}
              {search && <ActiveChip label={`“${search}”`} onClear={() => patchParams({ q: '' })} />}
            </div>
            <div className="flex items-center gap-gutter-sm">
              <label htmlFor="sort-select" className="shop-label text-[12px] text-shop-on-surface-variant">Sort by:</label>
              <select
                id="sort-select"
                value={sort}
                onChange={(event) => patchParams({ sort: event.target.value })}
                className="bg-shop-surface-lowest border border-shop-outline-variant rounded py-1.5 pl-3 pr-8 shop-label text-[12px]"
              >
                <option value="featured">Featured</option>
                <option value="name">Name</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
            </div>
          </div>
          {isLoading ? (
            <p className="text-shop-on-surface-variant">Loading catalog…</p>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-gutter-md md:gap-gutter-lg items-stretch">
              {filtered.map((product) => (
                <ShopProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
          {!isLoading && filtered.length === 0 && (
            <p className="text-shop-on-surface-variant">No matching goods. Try another store, size, or search.</p>
          )}
        </div>
      </div>
    </main>
  );
}

function FilterGroup({ label, children }) {
  return (
    <div>
      <h3 className="shop-label text-[11px] uppercase text-shop-on-surface-variant mb-2">{label}</h3>
      <div className="flex flex-wrap gap-gutter-sm">{children}</div>
    </div>
  );
}

function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center px-3 py-1.5 rounded-full border shop-label text-[12px] ${
        active
          ? 'bg-shop-primary text-shop-on-primary border-shop-primary'
          : 'bg-shop-surface-lowest text-shop-on-surface border-shop-outline-variant'
      }`}
    >
      {children}
    </button>
  );
}

function ActiveChip({ label, onClear }) {
  return (
    <span className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1 rounded-full bg-shop-surface-variant text-shop-on-surface-variant border border-shop-outline-variant shop-label text-[12px]">
      {label}
      <button type="button" aria-label={`Remove ${label}`} onClick={onClear}>
        <span className="material-symbols-outlined text-[16px]">close</span>
      </button>
    </span>
  );
}
