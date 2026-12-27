import { useTranslation } from 'react-i18next';
import { LANGUAGES } from '../i18n/languages';

export default function LanguageSwitcher({ className = '' }) {
  const { i18n, t } = useTranslation();
  const active = (i18n.resolvedLanguage || i18n.language || 'en').split('-')[0];

  return (
    <div
      role="group"
      aria-label={t('language.label')}
      className={`inline-flex items-center rounded border border-outline-variant/40 bg-surface-container-low p-0.5 ${className}`}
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
              selected
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {language.short}
          </button>
        );
      })}
    </div>
  );
}
