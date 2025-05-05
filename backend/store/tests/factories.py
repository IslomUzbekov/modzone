import factory
from django.contrib.auth.models import User
from factory.declarations import (
    PostGenerationMethodCall,
    Sequence,
    SubFactory,
)

from store.models import Cart, CartItem, Category, Order, OrderItem, Product


class UserFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = User
        '''
        Для предотвращения предупреждения можно использовать
        skip_postgeneration_save=True
        '''
        skip_postgeneration_save = True

    username = Sequence(lambda n: f"user{n}")
    password = PostGenerationMethodCall('set_password', '12345')

    # Вызываем save явно, чтобы сохранить объект
    @factory.post_generation
    def save_user(self, create, extracted, **kwargs):
        if create:
            self.save()


class CategoryFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Category

    name = Sequence(lambda n: f"Category {n}")
    slug = Sequence(lambda n: f"category-{n}")


class ProductFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Product

    name = Sequence(lambda n: f"Product {n}")
    description = "Описание товара"
    price = 100.00
    stock = 10
    category = SubFactory(CategoryFactory)


class CartFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Cart

    user = SubFactory(UserFactory)
    is_active = True


class CartItemFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = CartItem

    cart = SubFactory(CartFactory)
    product = SubFactory(ProductFactory)
    quantity = 2
