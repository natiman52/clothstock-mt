import { getToken } from '../utils/token';

const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8001').replace(/\/+$/, '');

export function qzSetupUrl(query = '') {
  const suffix = query ? `?${query}` : '';
  return `${API_BASE_URL}/api/barcodes/qz/setup/${suffix}`;
}

export function detectQzSetupPlatform() {
  const ua = navigator.userAgent || '';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Mac OS|Macintosh/i.test(ua)) return 'macos';
  return 'linux';
}

export function setupFilename(platform = detectQzSetupPlatform()) {
  if (platform === 'windows') return 'clothstock-qz-setup.ps1';
  if (platform === 'macos') return 'clothstock-qz-setup.command';
  return 'clothstock-qz-setup.sh';
}

export function openQzSetupPage() {
  window.open(qzSetupUrl(), '_blank', 'noopener,noreferrer');
}

export async function downloadQzSetup(platform = detectQzSetupPlatform()) {
  const token = getToken();
  const response = await fetch(qzSetupUrl(`os=${platform}`), {
    headers: token ? { Authorization: `Token ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error('Could not download the QZ Tray installer.');
  }
  const blob = await response.blob();
  const filename = setupFilename(platform);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  if (platform === 'windows') {
    return `Downloaded ${filename}. Right-click it → Run with PowerShell, then Connect QZ Tray.`;
  }
  if (platform === 'macos') {
    return `Downloaded ${filename}. Double-click it, then Connect QZ Tray.`;
  }
  return `Downloaded ${filename}. In a terminal run: bash ~/Downloads/${filename}`;
}

export async function installQzCertificate() {
  openQzSetupPage();
  const message = await downloadQzSetup();
  return `${message} A setup page also opened in your browser for other devices.`;
}
