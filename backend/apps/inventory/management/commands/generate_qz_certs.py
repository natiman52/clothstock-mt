from pathlib import Path
from shutil import copyfile

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.inventory.qz_auth import cert_path, key_path


class Command(BaseCommand):
    help = 'Trust the QZ certificate in certs/qz on this machine (override.crt).'

    def handle(self, *args, **options):
        cert = cert_path()
        key = key_path()
        if not cert.is_file():
            raise CommandError(f'Missing {cert}. Add digital-certificate.pem to certs/qz.')
        if not key.is_file() and not (cert.parent / 'key.pem').is_file():
            raise CommandError(f'Missing {key}. Add privateKey.pfx or key.pem to certs/qz.')
        override = Path.home() / '.qz' / 'override.crt'
        override.parent.mkdir(parents=True, exist_ok=True)
        copyfile(cert, override)
        override.chmod(0o644)
        self.stdout.write(self.style.SUCCESS(f'Using certificate {cert}'))
        self.stdout.write(f'Using key {key}')
        self.stdout.write(f'Wrote QZ override CA {override}')
        if getattr(settings, 'QZ_KEY_PASSWORD', '') == '' and key.suffix.lower() in {'.pfx', '.p12'}:
            self.stdout.write(self.style.WARNING(
                'Set QZ_KEY_PASSWORD if the PKCS#12 key is encrypted. Signing will fall back to key.pem when present.'
            ))
        self.stdout.write(
            'Restart QZ Tray with: QZ_OPTS="-DtrustedRootCert=$HOME/.qz/override.crt" /opt/qz-tray/qz-tray'
        )
