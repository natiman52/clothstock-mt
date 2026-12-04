import { isTauri, pos } from '../api/pos';

export async function installQzCertificate(apiUrl = 'http://localhost:8001') {
  if (isTauri()) {
    return pos('install_qz_certificate');
  }
  const origin = String(apiUrl || 'http://localhost:8001').replace(/\/+$/, '');
  window.open(`${origin}/api/barcodes/qz/setup/`, '_blank', 'noopener,noreferrer');
  return 'Opened the QZ certificate installer. Download and run it, then click Connect QZ Tray.';
}
