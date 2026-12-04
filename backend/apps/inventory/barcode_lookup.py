import json
import re
import urllib.error
import urllib.parse
import urllib.request

from django.conf import settings as django_settings

from .models import Variant

USER_AGENT = 'ClothStock/1.0 (upcitemdb)'
TIMEOUT = float(getattr(django_settings, 'BARCODE_LOOKUP_TIMEOUT', 4) or 4)


def normalize_code(value):
    return re.sub(r'[^0-9A-Za-z]', '', str(value or '').strip())


def _http_json(url, timeout=TIMEOUT):
    request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT, 'Accept': 'application/json'})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        raw = response.read().decode('utf-8', errors='replace')
    return json.loads(raw)


def _parse_price(value):
    if value is None:
        return None
    text = str(value).replace(',', '').strip()
    match = re.search(r'(\d+(?:\.\d+)?)', text)
    if not match:
        return None
    try:
        return float(match.group(1))
    except ValueError:
        return None


def _code_candidates(code):
    digits = re.sub(r'\D', '', code)
    seen = []
    for candidate in (code, digits, ('0' + digits) if len(digits) == 12 else '', digits[1:] if len(digits) == 13 and digits.startswith('0') else ''):
        if candidate and candidate not in seen:
            seen.append(candidate)
    return seen


def _from_upcitemdb(code):
    for candidate in _code_candidates(code):
        query = urllib.parse.urlencode({'upc': candidate})
        try:
            data = _http_json(f'https://api.upcitemdb.com/prod/trial/lookup?{query}')
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError, json.JSONDecodeError, OSError):
            continue
        items = data.get('items') or []
        if not items:
            continue
        item = items[0]
        return {
            'source': 'upcitemdb',
            'title': item.get('title') or '',
            'brand': item.get('brand') or '',
            'description': item.get('description') or '',
            'size': item.get('size') or '',
            'color': item.get('color') or '',
            'category': item.get('category') or '',
            'price': _parse_price(item.get('lowest_recorded_price')),
        }
    return None


def _from_openfoodfacts(code):
    digits = re.sub(r'\D', '', code) or code
    data = _http_json(f'https://world.openfoodfacts.org/api/v2/product/{urllib.parse.quote(digits)}.json')
    if data.get('status') != 1:
        return None
    product = data.get('product') or {}
    return {
        'source': 'openfoodfacts',
        'title': product.get('product_name') or product.get('generic_name') or '',
        'brand': product.get('brands') or '',
        'description': product.get('generic_name') or '',
        'size': '',
        'color': '',
        'category': product.get('categories') or '',
        'price': None,
    }


def _external_lookup(code):
    providers = (_from_upcitemdb, _from_openfoodfacts)
    for provider in providers:
        try:
            result = provider(code)
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError, json.JSONDecodeError, OSError):
            result = None
        if result and (result.get('title') or result.get('size') or result.get('color')):
            return result
    return None


def lookup_barcode(code):
    code = normalize_code(code)
    if not code:
        return {
            'code': '',
            'existing': None,
            'suggestion': None,
            'message': 'Scan or enter a barcode.',
        }

    variant = Variant.objects.select_related('product').filter(barcode__iexact=code).first()
    existing = None
    if variant:
        existing = {
            'id': str(variant.id),
            'product_id': str(variant.product_id),
            'product_name': variant.product.name,
            'sku': variant.sku,
            'barcode': variant.barcode,
            'size': variant.size,
            'color': variant.color,
        }

    remote = None if existing else _external_lookup(code)
    raw_size = str((remote or {}).get('size') or '').strip()
    raw_color = str((remote or {}).get('color') or '').strip()

    suggestion = {
        'barcode': code,
        'size': raw_size,
        'color': raw_color,
        'price': (remote or {}).get('price'),
        'source': (remote or {}).get('source') or ('internal' if existing else 'none'),
    }

    if existing:
        message = f'That barcode is already {existing["sku"]} on {existing["product_name"]}.'
    elif suggestion['source'] == 'none':
        message = 'No catalog match. Barcode added to the variant row; fill size and color if needed.'
    else:
        message = f'Variant filled from {suggestion["source"]}.'

    return {
        'code': code,
        'existing': existing,
        'suggestion': suggestion,
        'message': message,
    }
