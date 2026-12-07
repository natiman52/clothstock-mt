import { Link } from 'react-router-dom';

function BannerCta({ href, className, children }) {
  const to = href || '/shop';
  if (/^https?:\/\//i.test(to)) {
    return <a href={to} className={className}>{children}</a>;
  }
  return <Link to={to} className={className}>{children}</Link>;
}

export default function HeroCopy({
  editorial,
  featuredName,
  colors,
  color,
  onSelectColor,
  cta,
  price,
  tone = 'default',
}) {
  const inverse = tone === 'inverse';
  const titleClass = inverse ? 'text-shop-on-inverse' : 'text-shop-on-surface';
  const bodyClass = inverse ? 'text-shop-on-inverse' : 'text-shop-on-surface-variant';
  return (
    <div className={`flex flex-col items-start ${inverse ? 'gap-gutter-sm' : 'gap-gutter-lg pr-gutter-md'}`}>
      {editorial.kicker && (
        <span className="px-2.5 py-1 rounded-sm bg-shop-surface-variant text-shop-on-surface-variant font-mono text-[11px] uppercase">
          {editorial.kicker}
        </span>
      )}
      <h1 className={`shop-display text-balance ${titleClass}`}>{editorial.title}</h1>
      <p className={`${inverse ? 'text-[14px] leading-5' : 'text-[16px] leading-6'} ${bodyClass}`}>{editorial.body}</p>
      {featuredName && color && (
        <p className={`font-mono text-[11px] uppercase tracking-wide ${bodyClass}`}>
          {featuredName} · {color}{price ? ` · ${price}` : ''}
        </p>
      )}
      {colors.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={`${featuredName || 'Featured'} colors`}>
          {colors.map((value) => {
            const selected = color === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelectColor(value)}
                className={`h-9 px-3 rounded-full border shop-label text-[12px] ${
                  selected
                    ? 'bg-shop-primary text-shop-on-primary border-shop-primary'
                    : inverse
                      ? 'bg-shop-surface-lowest/90 text-shop-on-surface border-shop-outline-variant'
                      : 'bg-shop-surface-lowest text-shop-on-surface border-shop-outline-variant'
                }`}
              >
                {value}
              </button>
            );
          })}
        </div>
      )}
      <div className={`flex items-center gap-gutter-md ${inverse ? '' : 'pt-gutter-xs'}`}>
        <BannerCta href={cta.href} className={`inline-flex items-center justify-center px-5 rounded-full bg-shop-primary text-shop-on-primary hover:bg-shop-primary-container shop-label text-[14px] ${inverse ? 'py-2.5' : 'py-3'}`}>
          {cta.label}
        </BannerCta>
        {!inverse && (
          <Link to="/policies" className="inline-flex items-center justify-center px-5 py-3 rounded-full bg-shop-surface-lowest text-shop-on-surface border border-shop-outline-variant shop-label text-[14px]">
            Store locations
          </Link>
        )}
      </div>
    </div>
  );
}
