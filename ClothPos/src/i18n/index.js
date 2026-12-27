import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '../locales/en/common.json';
import ti from '../locales/ti/common.json';
import am from '../locales/am/common.json';
import { LANGUAGE_CODES, LANGUAGE_STORAGE_KEY } from './languages';

function readStoredLanguage() {
  try {
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (stored && LANGUAGE_CODES.includes(stored)) return stored;
  } catch {
    // Private browsing still starts in English.
  }
  return 'en';
}

function applyDocumentLanguage(code) {
  const language = LANGUAGE_CODES.includes(code) ? code : 'en';
  document.documentElement.lang = language;
  document.documentElement.dir = 'ltr';
}

i18n.use(initReactI18next).init({
  resources: {
    en: { common: en },
    ti: { common: ti },
    am: { common: am },
  },
  lng: readStoredLanguage(),
  fallbackLng: 'en',
  supportedLngs: LANGUAGE_CODES,
  ns: ['common'],
  defaultNS: 'common',
  interpolation: { escapeValue: false },
  returnNull: false,
  initImmediate: false,
  react: { useSuspense: false },
});

applyDocumentLanguage(i18n.resolvedLanguage || i18n.language);

i18n.on('languageChanged', (code) => {
  const language = String(code || 'en').split('-')[0];
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // The in-memory language still changes when storage is blocked.
  }
  applyDocumentLanguage(language);
});

export default i18n;
