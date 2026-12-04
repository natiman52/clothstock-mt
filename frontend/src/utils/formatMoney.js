export const CURRENCY_CODE = 'ERN';

export default function formatMoney(value) {
  const amount = Number(value);
  const n = Number.isFinite(amount) ? amount : 0;
  return `ERN ${n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatMoneyCompact(value) {
  const amount = Number(value || 0);
  if (!Number.isFinite(amount)) return 'ERN 0';
  if (Math.abs(amount) >= 1000) return `ERN ${(amount / 1000).toFixed(1)}k`;
  return `ERN ${amount}`;
}
