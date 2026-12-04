from __future__ import annotations

import json

from .qz_auth import read_certificate


def detect_os(user_agent: str) -> str:
    ua = (user_agent or '').lower()
    if 'windows' in ua:
        return 'windows'
    if 'mac os' in ua or 'macintosh' in ua:
        return 'macos'
    return 'linux'


def filename_for(os_name: str) -> str:
    return {
        'windows': 'clothstock-qz-setup.ps1',
        'macos': 'clothstock-qz-setup.command',
        'linux': 'clothstock-qz-setup.sh',
    }.get(os_name, 'clothstock-qz-setup.sh')


def content_type_for(os_name: str) -> str:
    if os_name == 'html':
        return 'text/html; charset=utf-8'
    if os_name == 'windows':
        return 'text/plain; charset=utf-8'
    return 'text/x-shellscript; charset=utf-8'


def linux_script(cert: str) -> str:
    return f'''#!/usr/bin/env bash
set -euo pipefail
# ClothStock QZ Tray trust installer. Run: bash clothstock-qz-setup.sh

CERT_FILE="${{HOME}}/.qz/override.crt"
LAUNCHER="${{HOME}}/.local/bin/qz-tray-clothstock"
mkdir -p "${{HOME}}/.qz" "${{HOME}}/.local/bin" "${{HOME}}/.local/share/applications" "${{HOME}}/.config/autostart"

cat > "$CERT_FILE" <<'CLOTHSTOCK_QZ_CERT'
{cert.strip()}
CLOTHSTOCK_QZ_CERT
chmod 644 "$CERT_FILE"

cat > "$LAUNCHER" <<EOF
#!/usr/bin/env bash
export QZ_OPTS="-DtrustedRootCert=$CERT_FILE"
for bin in /opt/qz-tray/qz-tray /usr/bin/qz-tray /usr/local/bin/qz-tray; do
  if [ -x "\\$bin" ]; then
    exec "\\$bin" "\\$@"
  fi
done
echo "QZ Tray is not installed. Download it from https://qz.io/download/" >&2
exit 1
EOF
chmod 755 "$LAUNCHER"

cat > "${{HOME}}/.local/share/applications/qz-tray.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=QZ Tray (ClothStock)
Exec=$LAUNCHER
Icon=qz-tray
Terminal=false
Categories=Utility;
EOF
cp "${{HOME}}/.local/share/applications/qz-tray.desktop" "${{HOME}}/.config/autostart/qz-tray.desktop"

pkill -f 'qz-tray.jar' >/dev/null 2>&1 || true
sleep 1
nohup "$LAUNCHER" >/tmp/qz-tray-clothstock.log 2>&1 &
echo "Installed ClothStock QZ certificate at $CERT_FILE"
echo "QZ Tray restarted with trustedRootCert. Connect again from Settings."
'''


def macos_script(cert: str) -> str:
    return f'''#!/bin/bash
set -euo pipefail
CERT_FILE="${{HOME}}/Library/Application Support/qz/override.crt"
LAUNCHER="${{HOME}}/Library/Application Support/qz/qz-tray-clothstock"
mkdir -p "${{HOME}}/Library/Application Support/qz"

cat > "$CERT_FILE" <<'CLOTHSTOCK_QZ_CERT'
{cert.strip()}
CLOTHSTOCK_QZ_CERT
chmod 644 "$CERT_FILE"

cat > "$LAUNCHER" <<EOF
#!/bin/bash
export QZ_OPTS="-DtrustedRootCert=$CERT_FILE"
open -a "QZ Tray" "$@"
EOF
chmod 755 "$LAUNCHER"

killall "QZ Tray" >/dev/null 2>&1 || true
sleep 1
QZ_OPTS="-DtrustedRootCert=$CERT_FILE" open -a "QZ Tray"
echo "Installed ClothStock QZ certificate at $CERT_FILE"
echo "QZ Tray restarted. Connect again from Settings."
'''


def windows_script(cert: str) -> str:
    pem = cert.strip().replace("'", "''")
    return f'''# ClothStock QZ Tray trust installer. Right-click → Run with PowerShell
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:APPDATA 'qz'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$certFile = Join-Path $dir 'override.crt'
@'
{pem}
'@ | Set-Content -Path $certFile -Encoding ascii
[Environment]::SetEnvironmentVariable('QZ_OPTS', "-DtrustedRootCert=$certFile", 'User')
$env:QZ_OPTS = "-DtrustedRootCert=$certFile"
$pf = 'C:\\Program Files\\QZ Tray\\override.crt'
try {{ Copy-Item $certFile $pf -Force -ErrorAction Stop }} catch {{ }}
Get-Process -Name 'qz-tray','java' -ErrorAction SilentlyContinue | Where-Object {{ $_.Path -like '*qz-tray*' }} | Stop-Process -Force -ErrorAction SilentlyContinue
$exe = 'C:\\Program Files\\QZ Tray\\qz-tray.exe'
if (Test-Path $exe) {{ Start-Process $exe }}
Write-Host "Installed ClothStock QZ certificate at $certFile"
Write-Host "Re-open Settings and click Connect QZ Tray."
'''


def script_for(os_name: str, cert: str | None = None) -> str:
    pem = cert or read_certificate()
    if os_name == 'windows':
        return windows_script(pem)
    if os_name == 'macos':
        return macos_script(pem)
    return linux_script(pem)


def html_installer() -> str:
    pem = read_certificate()
    payload = {
        'linux': {'filename': filename_for('linux'), 'body': linux_script(pem)},
        'windows': {'filename': filename_for('windows'), 'body': windows_script(pem)},
        'macos': {'filename': filename_for('macos'), 'body': macos_script(pem)},
    }
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Install ClothStock QZ certificate</title>
  <style>
    body {{ font-family: ui-sans-serif, system-ui, sans-serif; background:#f4f1ea; color:#1c1917; margin:0; }}
    main {{ max-width: 40rem; margin: 2.5rem auto; background:#fff; border-radius:1rem; padding:1.75rem; box-shadow:0 8px 30px rgba(0,0,0,.06); }}
    h1 {{ font-size:1.4rem; margin:0 0 .5rem; }}
    p {{ line-height:1.45; color:#57534e; }}
    button {{ appearance:none; border:0; background:#1c1917; color:#fff; height:2.75rem; padding:0 1.25rem; border-radius:.7rem; font-weight:600; cursor:pointer; }}
    button.secondary {{ background:#e7e5e4; color:#1c1917; margin-left:.5rem; }}
    .ok {{ margin-top:1rem; color:#047857; }}
    code {{ font-size:.85rem; background:#f5f5f4; padding:.1rem .3rem; border-radius:.3rem; }}
  </style>
</head>
<body>
  <main>
    <h1>Install QZ Tray certificate</h1>
    <p>This workstation needs QZ Tray trusted for ClothStock label printing. QZ Tray must already be installed. This installer writes the ClothStock certificate and restarts QZ Tray so the cert shows as valid.</p>
    <p>Detected: <strong id="os">…</strong></p>
    <p>
      <button id="install" type="button">Install</button>
      <button id="other" class="secondary" type="button">Download for another OS</button>
    </p>
    <p class="ok" id="status"></p>
    <p>After it finishes, return to ClothStock Settings and click <code>Connect QZ Tray</code>.</p>
  </main>
  <script>
    const PACKAGES = {json.dumps(payload)};
    function detect() {{
      const ua = navigator.userAgent;
      if (/Windows/i.test(ua)) return 'windows';
      if (/Mac OS|Macintosh/i.test(ua)) return 'macos';
      return 'linux';
    }}
    function download(os) {{
      const item = PACKAGES[os];
      const blob = new Blob([item.body], {{ type: 'application/octet-stream' }});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      const how = os === 'windows'
        ? 'Right-click the downloaded .ps1 → Run with PowerShell.'
        : os === 'macos'
          ? 'Double-click the downloaded .command file (or run it in Terminal).'
          : 'In Terminal run: bash ~/Downloads/' + item.filename;
      document.getElementById('status').textContent = 'Downloaded ' + item.filename + '. ' + how;
    }}
    const os = detect();
    document.getElementById('os').textContent = os;
    document.getElementById('install').onclick = () => download(os);
    document.getElementById('other').onclick = () => {{
      const next = prompt('Type linux, windows, or macos', os);
      if (next && PACKAGES[next.trim().toLowerCase()]) download(next.trim().toLowerCase());
    }};
  </script>
</body>
</html>
'''
