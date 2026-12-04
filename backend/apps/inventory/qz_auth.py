from __future__ import annotations

import base64
import os
import subprocess
import tempfile
from pathlib import Path

from django.conf import settings


def _qz_dir() -> Path:
    return Path(settings.BASE_DIR) / 'certs' / 'qz'


def cert_path() -> Path:
    configured = Path(getattr(settings, 'QZ_CERT_PATH', '') or '')
    if configured.name:
        return configured
    for name in ('digital-certificate.pem', 'digital-certificate.txt'):
        path = _qz_dir() / name
        if path.is_file():
            return path
    return _qz_dir() / 'digital-certificate.pem'


def key_path() -> Path:
    configured = Path(getattr(settings, 'QZ_KEY_PATH', '') or '')
    if configured.name:
        return configured
    for name in ('privateKey.pfx', 'private-key.pfx', 'key.pem', 'private-key.pem'):
        path = _qz_dir() / name
        if path.is_file():
            return path
    return _qz_dir() / 'privateKey.pfx'


def read_certificate() -> str:
    path = cert_path()
    if not path.is_file():
        raise FileNotFoundError(
            f'QZ Tray certificate is missing at {path}. Place digital-certificate.pem in certs/qz.'
        )
    text = path.read_text(encoding='utf-8').strip()
    begin = text.find('-----BEGIN CERTIFICATE-----')
    end = text.find('-----END CERTIFICATE-----')
    if begin < 0 or end < 0:
        raise FileNotFoundError(f'{path} is not a PEM certificate.')
    return text[begin:end + len('-----END CERTIFICATE-----')] + '\n'


def _key_password() -> str:
    return str(getattr(settings, 'QZ_KEY_PASSWORD', '') or os.getenv('QZ_KEY_PASSWORD', ''))


def _extract_pfx_key(path: Path) -> bytes:
    env = os.environ.copy()
    env['QZ_KEY_PASSWORD'] = _key_password()
    completed = subprocess.run(
        ['openssl', 'pkcs12', '-in', str(path), '-nocerts', '-nodes', '-passin', 'env:QZ_KEY_PASSWORD'],
        capture_output=True,
        check=False,
        env=env,
    )
    if completed.returncode != 0:
        detail = (completed.stderr or completed.stdout).decode('utf-8', errors='replace').strip()
        fallback = _qz_dir() / 'key.pem'
        if fallback.is_file():
            return fallback.read_bytes()
        raise RuntimeError(detail or 'Could not open the QZ Tray PKCS#12 key. Set QZ_KEY_PASSWORD.')
    return completed.stdout


def _signer_key_bytes() -> bytes:
    path = key_path()
    if not path.is_file():
        raise FileNotFoundError(
            f'QZ Tray private key is missing at {path}. Place privateKey.pfx or key.pem in certs/qz.'
        )
    if path.suffix.lower() in {'.pfx', '.p12'}:
        return _extract_pfx_key(path)
    return path.read_bytes()


def sign_request(message: str) -> str:
    key_bytes = _signer_key_bytes()
    with tempfile.NamedTemporaryFile(prefix='qz-key-', suffix='.pem', delete=True) as handle:
        handle.write(key_bytes)
        handle.flush()
        completed = subprocess.run(
            ['openssl', 'dgst', '-sha512', '-sign', handle.name],
            input=message.encode('utf-8'),
            capture_output=True,
            check=False,
        )
    if completed.returncode != 0:
        detail = (completed.stderr or completed.stdout).decode('utf-8', errors='replace').strip()
        raise RuntimeError(detail or 'openssl could not sign the QZ Tray request.')
    return base64.b64encode(completed.stdout).decode('ascii')
