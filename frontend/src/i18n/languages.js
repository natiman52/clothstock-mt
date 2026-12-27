export const LANGUAGE_STORAGE_KEY = 'clothstock.language';

/** Picker order: English is used first, then Tigrinya, then Amharic. */
export const LANGUAGES = [
  { code: 'en', nativeName: 'English', short: 'EN' },
  { code: 'ti', nativeName: 'ትግርኛ', short: 'ትግ' },
  { code: 'am', nativeName: 'አማርኛ', short: 'አማ' },
];

export const LANGUAGE_CODES = LANGUAGES.map((language) => language.code);
