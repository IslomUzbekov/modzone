from decimal import Decimal

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase


class CatalogMigrationTests(TransactionTestCase):
    old = [('store', '0005_alter_product_image')]
    new = [('store', '0007_backfill_catalog')]

    def test_legacy_data_preserved_and_variant_created(self):
        executor = MigrationExecutor(connection)
        executor.migrate(self.old)
        self.addCleanup(self.restore_latest)
        apps = executor.loader.project_state(self.old).apps
        category = apps.get_model('store', 'Category').objects.create(
            name='Legacy', slug='legacy',
        )
        product = apps.get_model('store', 'Product').objects.create(
            name='Old product', description='Keep', category=category,
            price=Decimal('123456.78'), stock=7, image='products/old.jpg',
        )
        user = apps.get_model('auth', 'User').objects.create(username='old')
        order = apps.get_model('store', 'Order').objects.create(
            user=user, total_price=product.price,
        )
        apps.get_model('store', 'OrderItem').objects.create(
            order=order, product=product, price=product.price, quantity=1,
        )
        executor = MigrationExecutor(connection)
        executor.migrate(self.new)
        apps = executor.loader.project_state(self.new).apps
        saved = apps.get_model('store', 'Product').objects.get(pk=product.pk)
        self.assertEqual(saved.price, product.price)
        self.assertEqual(saved.stock, 7)
        self.assertEqual(saved.description, 'Keep')
        self.assertEqual(saved.image.name, 'products/old.jpg')
        self.assertFalse(saved.is_published)
        variant = apps.get_model('store', 'ProductVariant').objects.get(
            product_id=product.pk,
        )
        self.assertEqual(variant.price, product.price)
        self.assertEqual(variant.stock_qty, 7)
        self.assertEqual(variant.sku, f'LEGACY-{product.pk}')
        self.assertEqual((variant.size, variant.color), ('', ''))
        image = apps.get_model('store', 'ProductImage').objects.get(
            product_id=product.pk,
        )
        self.assertEqual(image.image.name, product.image.name)
        item = apps.get_model('store', 'OrderItem').objects.get(order_id=order.pk)
        self.assertEqual(item.product_id, product.pk)
        self.assertEqual(item.price, product.price)

    def restore_latest(self):
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())


class ImageColorMigrationTests(TransactionTestCase):
    def test_old_images_remain_general_and_keep_data(self):
        old = [('store', '0007_backfill_catalog')]
        new = [('store', '0008_productimage_color')]
        executor = MigrationExecutor(connection)
        executor.migrate(old)
        self.addCleanup(self.restore_latest)
        apps = executor.loader.project_state(old).apps
        category = apps.get_model('store', 'Category').objects.create(
            name='Old', slug='old',
        )
        product = apps.get_model('store', 'Product').objects.create(
            name='Old', category=category, price=10, stock=2,
        )
        image = apps.get_model('store', 'ProductImage').objects.create(
            product=product, image='products/original.jpg',
            alt='Original', sort_order=7,
        )
        variant = apps.get_model('store', 'ProductVariant').objects.create(
            product=product, sku='OLD', color=' White ', price=10, stock_qty=2,
        )
        executor = MigrationExecutor(connection)
        executor.migrate(new)
        apps = executor.loader.project_state(new).apps
        saved = apps.get_model('store', 'ProductImage').objects.get(pk=image.pk)
        self.assertEqual(saved.color, '')
        self.assertEqual(saved.image.name, 'products/original.jpg')
        self.assertEqual(saved.alt, 'Original')
        self.assertEqual(saved.sort_order, 7)
        self.assertEqual(saved.product_id, product.pk)
        saved_variant = apps.get_model('store', 'ProductVariant').objects.get(
            pk=variant.pk,
        )
        self.assertEqual(saved_variant.color, ' White ')
        self.assertEqual(saved_variant.stock_qty, 2)
        self.assertEqual(apps.get_model('store', 'Product').objects.count(), 1)

    def restore_latest(self):
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())


class LocalizationMigrationTests(TransactionTestCase):
    def test_legacy_catalog_is_preserved_without_translation(self):
        old = [('store', '0008_productimage_color')]
        new = [('store', '0009_data_localization')]
        executor = MigrationExecutor(connection)
        executor.migrate(old)
        self.addCleanup(self.restore_latest)
        apps = executor.loader.project_state(old).apps
        category = apps.get_model('store', 'Category').objects.create(
            name=' Одежда ', slug='old-clothes',
        )
        product = apps.get_model('store', 'Product').objects.create(
            name=' Ko‘ylak ', description=' Original text ', category=category,
            price=Decimal('120.50'), stock=8, is_published=True,
        )
        apps.get_model('store', 'ProductVariant').objects.create(
            product=product, sku='LOCALIZE', color='White', size='M',
            price=Decimal('120.50'), stock_qty=8,
        )
        apps.get_model('store', 'ProductImage').objects.create(
            product=product, image='products/keep.jpg', color='white',
            alt='Keep', sort_order=3,
        )
        # Historical invalid text must survive migration, not be guessed/fixed.
        apps.get_model('store', 'Product').objects.create(
            name='   ', description='', category=category, price=0,
        )
        before = {
            model: list(apps.get_model('store', model).objects.order_by('pk').values())
            for model in ('Category', 'Product', 'ProductVariant', 'ProductImage')
        }
        executor = MigrationExecutor(connection)
        executor.migrate(new)
        apps = executor.loader.project_state(new).apps
        for model, rows in before.items():
            after = list(apps.get_model('store', model).objects.order_by('pk').values())
            self.assertEqual(len(after), len(rows))
            for saved, original in zip(after, rows):
                self.assertEqual({key: saved[key] for key in original}, original)
                for key in set(saved) - set(original):
                    self.assertEqual(saved[key], '')

    def restore_latest(self):
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())

class CheckoutCompatibilityMigrationTests(TransactionTestCase):
    def test_legacy_orders_and_stock_survive_telegram_and_checkout_migrations(self):
        old = [("store", "0011_alter_productvariant_sku")]
        new = [("store", "0015_storefront_merchandising")]
        executor = MigrationExecutor(connection)
        executor.migrate(old)
        apps = executor.loader.project_state(old).apps
        buyer = apps.get_model("auth", "User").objects.create(username="legacy-buyer")
        category = apps.get_model("store", "Category").objects.create(name="Old", slug="old")
        product = apps.get_model("store", "Product").objects.create(name="Old", category=category)
        variant = apps.get_model("store", "ProductVariant").objects.create(
            product=product, sku="OLD", price=12, stock_qty=5,
        )
        order_model = apps.get_model("store", "Order")
        # The old schema admitted negative historical totals.
        order = order_model.objects.create(user=buyer, status="shipped", total_price=Decimal("-12.00"))
        item = apps.get_model("store", "OrderItem").objects.create(
            order=order, product=product, quantity=1, price=Decimal("12.00"),
        )

        try:
            executor = MigrationExecutor(connection)
            executor.migrate(new)
        except Exception:
            order_model.objects.filter(pk=order.pk).delete()
            MigrationExecutor(connection).migrate(new)
            raise

        apps = executor.loader.project_state(new).apps
        saved = apps.get_model("store", "Order").objects.get(pk=order.pk)
        self.assertEqual((saved.user_id, saved.status, saved.total_price), (buyer.pk, "shipped", Decimal("-12.00")))
        self.assertIsNone(saved.idempotency_key)
        saved_item = apps.get_model("store", "OrderItem").objects.get(pk=item.pk)
        self.assertEqual((saved_item.product_id, saved_item.price, saved_item.quantity), (product.pk, Decimal("12.00"), 1))
        self.assertIsNone(saved_item.variant_id)
        saved_variant = apps.get_model("store", "ProductVariant").objects.get(pk=variant.pk)
        self.assertEqual(saved_variant.stock_qty, 5)
        self.assertEqual(saved_variant.price, Decimal("12.00"))
        self.assertIsNone(saved_variant.compare_at_price)
        self.assertFalse(apps.get_model("store", "TelegramProfile").objects.exists())
