export const PRODUCT_NAME_MAX = 12;

export function truncateLabel(value, max = PRODUCT_NAME_MAX) {
  const text = String(value || '').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max)}…`;
}
