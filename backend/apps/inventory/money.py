CURRENCY_CODE = 'ERN'


def format_ern(value):
    if value is None or value == '':
        return ''
    try:
        amount = float(value)
    except (TypeError, ValueError):
        return str(value)
    return f'{CURRENCY_CODE} {amount:,.2f}'
