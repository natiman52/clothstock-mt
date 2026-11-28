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

function fallbackForStatus(status) {
  if (status === 401) return 'Please sign in again.';
  if (status === 403) return 'You do not have permission to do that.';
  if (status === 404) return 'That record could not be found.';
  if (status === 409) return 'This change conflicts with existing data.';
  if (status === 429) return 'Too many attempts. Wait a moment and try again.';
  if (status >= 500) return 'ClothStock is temporarily unavailable. Try again shortly.';
  return 'The request could not be completed.';
}

export function formatApiError(error, fallback = 'The request could not be completed.') {
  if (!error) return fallback;
  const fromPayload = flattenPayload(error.data ?? error.response?.data);
  if (fromPayload && !looksTechnical(fromPayload)) return fromPayload;
  const fromMessage = typeof error.message === 'string' ? error.message.trim() : '';
  if (fromMessage && !looksTechnical(fromMessage)) return fromMessage;
  return fallbackForStatus(Number(error.status)) || fallback;
}
