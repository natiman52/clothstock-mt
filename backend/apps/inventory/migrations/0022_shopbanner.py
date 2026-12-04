from django.db import migrations, models
import apps.inventory.models


DEFAULT_BANNERS = [
    {
        'kicker': 'Asmara & Highland Craft',
        'title': 'Handcrafted Eritrean buna & artisan goods.',
        'body': 'See what each local partner store carries in stock before you visit in person.',
        'cta_label': 'Browse store stock',
        'cta_href': '/shop',
        'image_url': 'https://lh3.googleusercontent.com/aida/ALJJyrBV1NJxxHkgn5aCG9gBA9PN5yyMcvkmje16NJn5ikNjVkbIsnw4RHut-4SbG1k3HId4z2bb5P8hCXHseTnOEQF57qy7xta7K0JvEwfJZmnENVMVMRYgEZcHw9XRpGnuQVpRYiUIVzpX0TInNgZ_axcpOxcW3IvykXRqinhU_eB1fiBoYBi0laAdKaiZ-kuFgGEKYun16PfaM55YZAh7PttDYhh7ZVT0ZCmNhZu72UuCsXpZ62D5_IFb5u-SyQ',
        'alt_text': 'Traditional Eritrean coffee ceremony table with a clay jebena pot, finjal cups, and woven mesob basket',
        'sort_order': 0,
    },
    {
        'kicker': 'Textiles · In Store',
        'title': 'Handwoven netela & tibeb cottons.',
        'body': 'Loomed cotton shawls and gabi throws stocked at our partner shops.',
        'cta_label': 'View textiles',
        'cta_href': '/shop',
        'image_url': 'https://lh3.googleusercontent.com/aida/ALJJyrCi4ugAh4jOlzOlBrQw4QKwKxI-havCTQvIdE8Zca2ItvtHBs8BxarCdr6QlJNj78horDHZRgp7GpqgqYRruhvVfnDml8I7vVlE9wCjA7xB9ckTuTcqj5ulYZxWxFmYOH-MmSAYb0itXdXui5wUYEYEvNhwFENHDcRJzsR0SiksZpPU0eYryb9Hb3A3p4HefiK0hzuA_8YcM2cTPzWnYerpLRG-FbbVkR1aQmbmhEl1BC94T9AimjGSdiJT',
        'alt_text': 'Folded handwoven Eritrean cotton netela shawl with tibeb border',
        'sort_order': 1,
    },
    {
        'kicker': 'Woven & Pantry',
        'title': 'Woven mesob & fresh berbere tins.',
        'body': 'Check live shelf counts for woven goods and small-batch pantry tins before heading in.',
        'cta_label': 'Explore catalog',
        'cta_href': '/shop',
        'image_url': 'https://lh3.googleusercontent.com/aida/ALJJyrBcaDOR70krAxIG0m7VoOMwE9_nTA4hbYB6utaF5Puc5Y_vjmaqM5aHLSLmRBisIl8PlPkD2fVfD_8PBefaD-fRzI6YTxLt4ZBpyjAi6HMXzsWPxcgDmP5uQih_OH5NQqgGOWxxjiBY4LzDD3qIhPs7PTjj_VH7HPrepCgnJMOS6pLcYqGShQS8naWLO_HTkvwlPFor_EHGJFM93CwOQenRyHHbDCEhvfFwaABSErkHwQpILzc3xQkB6t-X',
        'alt_text': 'Handwoven Eritrean mesob basket',
        'sort_order': 2,
    },
]


def seed_banners(apps, schema_editor):
    ShopBanner = apps.get_model('inventory', 'ShopBanner')
    if ShopBanner.objects.exists():
        return
    for row in DEFAULT_BANNERS:
        ShopBanner.objects.create(**row, is_active=True)


def unseed_banners(apps, schema_editor):
    ShopBanner = apps.get_model('inventory', 'ShopBanner')
    titles = [row['title'] for row in DEFAULT_BANNERS]
    ShopBanner.objects.filter(title__in=titles).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('inventory', '0021_productimage'),
    ]

    operations = [
        migrations.CreateModel(
            name='ShopBanner',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('kicker', models.CharField(blank=True, default='', max_length=120)),
                ('title', models.CharField(max_length=255)),
                ('body', models.TextField(blank=True, default='')),
                ('cta_label', models.CharField(blank=True, default='Browse store stock', max_length=80)),
                ('cta_href', models.CharField(blank=True, default='/shop', max_length=255)),
                ('image', models.ImageField(blank=True, null=True, upload_to=apps.inventory.models.shop_banner_upload_to)),
                ('image_url', models.TextField(blank=True, default='')),
                ('alt_text', models.CharField(blank=True, default='', max_length=255)),
                ('sort_order', models.PositiveIntegerField(default=0)),
                ('is_active', models.BooleanField(default=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'verbose_name': 'Shop banner',
                'verbose_name_plural': 'Shop banners',
                'ordering': ['sort_order', 'id'],
            },
        ),
        migrations.RunPython(seed_banners, unseed_banners),
    ]
