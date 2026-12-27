import apiClient from '../api/client';
import i18n from '../i18n';

export const NETWORK_QZ_TARGET = '127.0.0.1:9100';
const PRINTER_KEY = 'clothstock_qz_printer';
let qzModule = null;
let securityConfigured = false;

async function loadQz() {
  if (!qzModule) {
    const imported = await import('qz-tray');
    qzModule = imported.default || imported;
  }
  return qzModule;
}

export function parseQzTarget(value) {
  const raw = String(value || '').trim();
  if (!raw) return { name: '' };
  const match = raw.match(/^(?:\[([^\]]+)\]|([^:\s]+)):(\d+)$/);
  if (match) {
    return { host: match[1] || match[2], port: Number(match[3]) };
  }
  return { name: raw };
}

export function getQzPrinterName() {
  try {
    return localStorage.getItem(PRINTER_KEY) || '';
  } catch {
    return '';
  }
}

export function setQzPrinterName(name) {
  const value = String(name || '').trim();
  try {
    if (value) localStorage.setItem(PRINTER_KEY, value);
    else localStorage.removeItem(PRINTER_KEY);
  } catch {
    // Private mode may block storage.
  }
  return value;
}

function describeTarget(target) {
  if (target.host) return `${target.host}:${target.port}`;
  return target.name || '';
}

function printerNames(found) {
  if (Array.isArray(found)) return found.map(String).filter(Boolean);
  if (found) return [String(found)];
  return [];
}

async function configureSecurity(qz) {
  if (securityConfigured) return;
  qz.security.setCertificatePromise(async () => {
    const data = await apiClient.get('/api/barcodes/qz/certificate/');
    const certificate = String(data?.certificate || '').trim();
    if (!certificate.includes('BEGIN CERTIFICATE')) {
      throw new Error(i18n.t('settings.qzNoCert'));
    }
    return certificate;
  }, { rejectOnFailure: true });
  if (typeof qz.security.setSignatureAlgorithm === 'function') {
    qz.security.setSignatureAlgorithm('SHA512');
  }
  qz.security.setSignaturePromise(async (toSign) => {
    const data = await apiClient.post('/api/barcodes/qz/sign/', { request: toSign });
    const signature = String(data?.signature || '').trim();
    if (!signature) {
      throw new Error(i18n.t('settings.qzNoSignature'));
    }
    return signature;
  });
  securityConfigured = true;
}

async function ensureConnected(qz) {
  await configureSecurity(qz);
  if (!qz.websocket.isActive()) {
    await qz.websocket.connect({ retries: 3, delay: 1 });
  }
}

function createConfig(qz, rawTarget) {
  const target = parseQzTarget(rawTarget);
  const options = { forceRaw: true };
  if (target.host) {
    return { config: qz.configs.create({ host: target.host, port: target.port }, options), target };
  }
  return { config: qz.configs.create(target.name, options), target };
}

export async function listQzPrinters() {
  const qz = await loadQz();
  await ensureConnected(qz);
  const found = await qz.printers.find().catch(() => []);
  const names = printerNames(found);
  if (!names.includes(NETWORK_QZ_TARGET)) names.push(NETWORK_QZ_TARGET);
  return names;
}

export async function qzPrinterStatus() {
  try {
    const printers = await listQzPrinters();
    const selected = getQzPrinterName();
    const chosen = selected && printers.includes(selected) ? selected : '';
    return {
      available: printers.length > 0,
      method: 'qz',
      target: chosen,
      printers,
      message: chosen
        ? i18n.t('settings.qzConnectedTo', { target: chosen })
        : printers.length
          ? i18n.t('settings.qzChoosePrinter')
          : i18n.t('settings.qzNoPrinter'),
    };
  } catch (err) {
    return {
      available: false,
      method: 'qz',
      target: getQzPrinterName(),
      printers: [],
      message: err?.message || i18n.t('settings.qzNotRunning'),
    };
  }
}

export async function connectQzTray() {
  return qzPrinterStatus();
}

export async function sendQzZpl(zpl) {
  const selected = getQzPrinterName();
  if (!selected) {
    throw new Error(i18n.t('settings.qzChooseInSettings'));
  }
  const qz = await loadQz();
  await ensureConnected(qz);
  const { config, target } = createConfig(qz, selected);
  if (!target.host && !target.name) {
    throw new Error(i18n.t('settings.qzChooseInSettings'));
  }
  await qz.print(config, [{ type: 'raw', format: 'command', data: zpl }]);
  const label = describeTarget(target);
  return {
    available: true,
    method: 'qz',
    target: label,
    message: i18n.t('settings.qzSent', { target: label }),
  };
}
