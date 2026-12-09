from django.db import migrations


def backfill_catalog(apps, schema_editor):
    alias = schema_editor.connection.alias
    Product = apps.get_model('store', 'Product')
    Variant = apps.get_model('store', 'ProductVariant')
    Image = apps.get_model('store', 'ProductImage')
    products = Product.objects.using(alias)
    if products.filter(price__lt=0).exists():
        raise RuntimeError(
            'Catalog migration stopped: legacy negative prices require review. '
            'No values have been replaced or deleted.'
        )
    for product in products.iterator(chunk_size=500):
        Variant.objects.using(alias).create(
            product_id=product.pk, sku=f'LEGACY-{product.pk}',
            size='', color='', price=product.price, stock_qty=product.stock,
            is_active=True,
        )
        if product.image:
            Image.objects.using(alias).create(
                product_id=product.pk, image=product.image.name,
                alt=product.name, sort_order=0,
            )


class Migration(migrations.Migration):
    dependencies = [('store', '0006_catalog_v1')]
    operations = [
        # A reverse data operation must not delete variants/images or overwrite
        # legacy prices. Rolling back the schema needs a separate backup plan.
        migrations.RunPython(backfill_catalog, migrations.RunPython.noop),
    ]
