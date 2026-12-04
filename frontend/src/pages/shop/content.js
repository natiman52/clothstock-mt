export const HERO_SLIDES = [
  {
    kicker: 'Asmara & Highland Craft',
    title: 'Handcrafted Eritrean buna & artisan goods.',
    body: 'See what each local partner store carries in stock before you visit in person.',
    cta: 'Browse store stock',
    href: '/shop',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrBV1NJxxHkgn5aCG9gBA9PN5yyMcvkmje16NJn5ikNjVkbIsnw4RHut-4SbG1k3HId4z2bb5P8hCXHseTnOEQF57qy7xta7K0JvEwfJZmnENVMVMRYgEZcHw9XRpGnuQVpRYiUIVzpX0TInNgZ_axcpOxcW3IvykXRqinhU_eB1fiBoYBi0laAdKaiZ-kuFgGEKYun16PfaM55YZAh7PttDYhh7ZVT0ZCmNhZu72UuCsXpZ62D5_IFb5u-SyQ',
    alt: 'Traditional Eritrean coffee ceremony table with a clay jebena pot, finjal cups, and woven mesob basket',
  },
  {
    kicker: 'Textiles · In Store',
    title: 'Handwoven netela & tibeb cottons.',
    body: 'Loomed cotton shawls and gabi throws stocked at our partner shops.',
    cta: 'View textiles',
    href: '/shop?q=jacket',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrCi4ugAh4jOlzOlBrQw4QKwKxI-havCTQvIdE8Zca2ItvtHBs8BxarCdr6QlJNj78horDHZRgp7GpqgqYRruhvVfnDml8I7vVlE9wCjA7xB9ckTuTcqj5ulYZxWxFmYOH-MmSAYb0itXdXui5wUYEYEvNhwFENHDcRJzsR0SiksZpPU0eYryb9Hb3A3p4HefiK0hzuA_8YcM2cTPzWnYerpLRG-FbbVkR1aQmbmhEl1BC94T9AimjGSdiJT',
    alt: 'Folded handwoven Eritrean cotton netela shawl with tibeb border',
  },
  {
    kicker: 'Woven & Pantry',
    title: 'Woven mesob & fresh berbere tins.',
    body: 'Check live shelf counts for woven goods and small-batch pantry tins before heading in.',
    cta: 'Explore catalog',
    href: '/shop',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrBcaDOR70krAxIG0m7VoOMwE9_nTA4hbYB6utaF5Puc5Y_vjmaqM5aHLSLmRBisIl8PlPkD2fVfD_8PBefaD-fRzI6YTxLt4ZBpyjAi6HMXzsWPxcgDmP5uQih_OH5NQqgGOWxxjiBY4LzDD3qIhPs7PTjj_VH7HPrepCgnJMOS6pLcYqGShQS8naWLO_HTkvwlPFor_EHGJFM93CwOQenRyHHbDCEhvfFwaABSErkHwQpILzc3xQkB6t-X',
    alt: 'Handwoven Eritrean mesob basket',
  },
];

export const POLICIES = [
  {
    title: 'Shipping & fragile packaging',
    body: 'Orders placed before 2pm PST ship same business day. Clay jebenas and finjal cups are double-boxed; free US shipping over ERN 75.',
  },
  {
    title: '30-day returns & breakage replacement',
    body: 'Unused textiles, baskets, and pottery may be returned within 30 days. Any transit breakage is replaced immediately at no cost.',
  },
  {
    title: 'Freshness & pantry goods',
    body: 'Berbere, shiro, and roasted highland buna are sealed in small batches. Unopened tins are eligible for return within 14 days.',
  },
  {
    title: 'Privacy & order data',
    body: 'We never sell customer emails or browsing data. Order records are encrypted and used strictly for fulfillment and customer care.',
  },
];

export function formatShopPrice(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return `ERN ${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function productPrice(product) {
  const prices = (product?.variants || [])
    .map((row) => Number(row.price || 0))
    .filter((value) => value > 0);
  if (!prices.length) return null;
  return Math.min(...prices);
}

export function productInStock(product) {
  if (Number(product?.total_stock || 0) > 0) return true;
  return (product?.variants || []).some((row) => Number(row.quantity_on_hand || 0) > 0);
}

export function productOptions(product, key) {
  return [...new Set((product?.variants || []).map((row) => String(row[key] || '').trim()).filter(Boolean))];
}

export function productMatchesStore(product, storeId) {
  if (!storeId || storeId === 'all') return true;
  return (product?.variants || []).some((row) =>
    (row.store_stock || []).some(
      (item) => String(item.store_id) === String(storeId) && Number(item.quantity || 0) > 0,
    ),
  );
}

export function productSearchText(product) {
  const variants = product?.variants || [];
  return [
    product?.name,
    product?.style_code,
    product?.category_name,
    product?.description,
    ...variants.flatMap((row) => [row.sku, row.barcode, row.size, row.color]),
  ]
    .join(' ')
    .toLowerCase();
}

export const shopHeaders = { 'X-Store-ID': 'all' };
