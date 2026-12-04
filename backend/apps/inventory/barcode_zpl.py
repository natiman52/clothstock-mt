from __future__ import annotations

import re
import socket

from .money import format_ern


def parse_printer_host(value: str | None) -> tuple[str, int] | None:
    host = (value or '').strip()
    if not host:
        return None
    if host.startswith('[') and ']' in host:
        end = host.index(']')
        ipv6 = host[1:end]
        rest = host[end + 1 :]
        port = int(rest[1:]) if rest.startswith(':') and rest[1:].isdigit() else 9100
        return ipv6, port
    if host.count(':') == 1:
        name, port_text = host.rsplit(':', 1)
        if port_text.isdigit():
            return name.strip(), int(port_text)
    return host, 9100


def detect_thermal_printer(host: str | None, timeout: float = 0.6) -> dict:
    parsed = parse_printer_host(host)
    if not parsed:
        return {
            'available': False,
            'method': 'none',
            'target': '',
            'message': 'No thermal printer host configured.',
        }
    name, port = parsed
    target = f'{name}:{port}'
    try:
        with socket.create_connection((name, port), timeout=timeout):
            return {
                'available': True,
                'method': 'tcp',
                'target': target,
                'message': f'Reached ZPL printer at {target}.',
            }
    except OSError as exc:
        return {
            'available': False,
            'method': 'none',
            'target': target,
            'message': f'Thermal printer at {target} did not respond ({exc}).',
        }


def send_zpl(host: str | None, zpl: str, timeout: float = 5.0) -> dict:
    parsed = parse_printer_host(host)
    if not parsed:
        raise ValueError('No thermal printer host configured.')
    payload = (zpl or '').encode('utf-8')
    if not payload.strip():
        raise ValueError('ZPL payload is empty.')
    name, port = parsed
    target = f'{name}:{port}'
    with socket.create_connection((name, port), timeout=timeout) as sock:
        sock.sendall(payload)
    return {
        'available': True,
        'method': 'tcp',
        'target': target,
        'message': f'Sent ZPL to {target}.',
    }


def _zpl_text(value, max_len=42) -> str:
    return re.sub(r'[\^~\\]', ' ', str(value or ''))[:max_len]


def _is_ean13(value: str) -> bool:
    digits = re.sub(r'\D', '', value or '')
    if len(digits) != 13:
        return False
    body = digits[:12]
    total = sum(int(d) * (1 if i % 2 == 0 else 3) for i, d in enumerate(body))
    check = str((10 - (total % 10)) % 10)
    return check == digits[12]


def render_zpl(rows) -> str:
    blocks = []
    for row in rows:
        name = _zpl_text(getattr(row, 'product', None) and row.product.name, 32)
        sku = _zpl_text(getattr(row, 'sku', ''), 28)
        meta = _zpl_text(f'{getattr(row, "size", "")} / {getattr(row, "color", "")}', 28)
        price = _zpl_text(format_ern(getattr(row, 'price', '')), 16)
        code = _zpl_text(getattr(row, 'barcode', ''), 32)
        digits = re.sub(r'\D', '', code)
        barcode_cmd = (
            f'^FO20,110^BY2,2,72^BEN,72,Y,N^FD{digits}^FS'
            if _is_ean13(code)
            else f'^FO20,110^BY2,2,72^BCN,72,Y,N,N^FD{code}^FS'
        )
        blocks.append(
            '\n'.join([
                '^XA',
                '^CI28',
                '^PW448',
                '^LL280',
                '^LH0,0',
                f'^FO20,16^A0N,28,28^FD{name}^FS',
                f'^FO20,48^A0N,22,22^FD{sku}^FS',
                f'^FO20,74^A0N,20,20^FD{meta}^FS',
                f'^FO300,16^A0N,28,28^FD{price}^FS',
                barcode_cmd,
                '^XZ',
            ])
        )
    return '\n'.join(blocks)
