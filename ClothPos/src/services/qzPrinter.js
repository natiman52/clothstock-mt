import { pos } from '../api/pos';

export const NETWORK_QZ_TARGET = '127.0.0.1:9100';
const PRINTER_KEY = 'clothpos_qz_printer';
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
    const certificate = String(await pos('qz_certificate') || '').trim();
    if (!certificate.includes('BEGIN CERTIFICATE')) {
      throw new Error('ClothStock did not return a QZ Tray certificate.');
    }
    return certificate;
  }, { rejectOnFailure: true });
  if (typeof qz.security.setSignatureAlgorithm === 'function') {
    qz.security.setSignatureAlgorithm('SHA512');
  }
  qz.security.setSignaturePromise(async (toSign) => {
    const signature = String(await pos('qz_sign', { request: toSign }) || '').trim();
    if (!signature) {
      throw new Error('ClothStock did not return a QZ Tray signature.');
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

async function savedPrinterName() {
  let preferred = getQzPrinterName();
  if (!preferred) {
    try {
      const settings = await pos('get_settings');
      preferred = String(settings?.qzPrinterName || '').trim();
      if (preferred) setQzPrinterName(preferred);
    } catch {
      preferred = '';
    }
  }
  return preferred;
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
    const selected = await savedPrinterName();
    const chosen = selected && printers.includes(selected) ? selected : '';
    return {
      available: printers.length > 0,
      method: 'qz',
      target: chosen,
      printers,
      message: chosen
        ? `QZ Tray is connected. Labels will print to ${chosen}.`
        : printers.length
          ? 'QZ Tray found printers. Choose one from the list.'
          : 'QZ Tray is connected but no printer was found.',
    };
  } catch (err) {
    return {
      available: false,
      method: 'qz',
      target: getQzPrinterName(),
      printers: [],
      message: err?.message || 'QZ Tray is not running. Install QZ Tray, trust the ClothStock certificate, then try again.',
    };
  }
}

export async function connectQzTray() {
  return qzPrinterStatus();
}

export async function sendQzZpl(zpl) {
  const selected = await savedPrinterName();
  if (!selected) {
    throw new Error('Choose a printer in Settings before printing.');
  }
  const qz = await loadQz();
  await ensureConnected(qz);
  const { config, target } = createConfig(qz, selected);
  if (!target.host && !target.name) {
    throw new Error('Choose a printer in Settings before printing.');
  }
  await qz.print(config, [{ type: 'raw', format: 'command', data: zpl }]);
  const label = describeTarget(target);
  return {
    available: true,
    method: 'qz',
    target: label,
    message: `Sent raw ZPL through QZ Tray to ${label}.`,
  };
}
