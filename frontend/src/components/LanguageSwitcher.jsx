import { useTranslation } from 'react-i18next';
import { LANGUAGES } from '../i18n/languages';

const tones = {
  shop: {
    group: 'border-shop-outline-variant bg-shop-surface-lowest',
    idle: 'text-shop-on-surface-variant hover:text-shop-on-surface',
    active: 'bg-shop-primary text-shop-on-primary',
  },
  admin: {
    group: 'border-outline-variant/40 bg-surface-container-low',
    idle: 'text-on-surface-variant hover:text-on-surface',
    active: 'bg-primary text-on-primary',
  },
};

export default function LanguageSwitcher({ tone = 'shop', className = '' }) {
  const { i18n, t } = useTranslation();
  const active = (i18n.resolvedLanguage || i18n.language || 'en').split('-')[0];
  const styles = tones[tone] || tones.shop;

  return (
    <div
      role="group"
      aria-label={t('language.label')}
      className={`inline-flex items-center rounded border p-0.5 ${styles.group} ${className}`}
    >
      {LANGUAGES.map((language) => {
        const selected = active === language.code;
        return (
          <button
            key={language.code}
            type="button"
            lang={language.code}
            aria-pressed={selected}
            title={language.nativeName}
            onClick={() => {
              if (!selected) i18n.changeLanguage(language.code);
            }}
            className={`px-2 h-8 rounded text-[12px] font-semibold leading-none ${
              selected ? styles.active : styles.idle
            }`}
          >
            {language.short}
          </button>
        );
      })}
    </div>
  );
}
