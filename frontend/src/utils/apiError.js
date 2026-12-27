function looksTechnical(text) {
  const value = String(text || '').trim();
  if (!value) return true;
  const lower = value.toLowerCase();
  return (
    value.startsWith('{')
    || value.startsWith('[')
    || /http\s*[45]\d\d/i.test(value)
    || lower.includes('status code')
    || lower.includes('traceback')
  );
}

function flattenPayload(data) {
  if (data == null) return '';
  if (typeof data === 'string') return looksTechnical(data) ? '' : data.trim();
  if (Array.isArray(data)) {
    return data.map(flattenPayload).filter(Boolean).join(' ');
  }
  if (typeof data !== 'object') return '';

  for (const key of ['error', 'detail', 'message', 'non_field_errors']) {
    const nested = flattenPayload(data[key]);
    if (nested) return nested;
  }

  return Object.entries(data)
    .filter(([key, value]) => {
      if (['status', 'status_code', 'statusCode'].includes(key)) return false;
      if (key === 'code' && (typeof value === 'number' || /^\d+$/.test(String(value)))) return false;
      return true;
    })
    .map(([, value]) => flattenPayload(value))
    .filter(Boolean)
    .join(' ');
}

import i18n from '../i18n';

const KNOWN_MESSAGES = {
  'Unable to log in with provided credentials.': 'errors.invalidCredentials',
};

function translateKnownMessage(text) {
  const key = KNOWN_MESSAGES[String(text || '').trim()];
  return key ? i18n.t(key) : text;
}

function fallbackForStatus(status) {
  if (status === 401) return i18n.t('errors.signInAgain');
  if (status === 403) return i18n.t('errors.forbidden');
  if (status === 404) return i18n.t('errors.notFound');
  if (status === 409) return i18n.t('errors.conflict');
  if (status === 429) return i18n.t('errors.tooMany');
  if (status >= 500) return i18n.t('errors.unavailable');
  return i18n.t('errors.requestFailed');
}

export function formatApiError(error, fallback = i18n.t('errors.requestFailed')) {
  if (!error) return fallback;
  const fromPayload = flattenPayload(error.data ?? error.response?.data);
  if (fromPayload && !looksTechnical(fromPayload)) return translateKnownMessage(fromPayload);
  const fromMessage = typeof error.message === 'string' ? error.message.trim() : '';
  if (fromMessage && !looksTechnical(fromMessage)) return translateKnownMessage(fromMessage);
  return fallbackForStatus(Number(error.status)) || fallback;
}
