# Modzone API для интеграции

API работает в пределах одного развёртывания. Передача UUID магазина не меняет базу данных.

## Customer API

Существующие маршруты, форматы и коды ошибок сохраняются.

| Маршруты под /api/ | Назначение |
| --- | --- |
| GET store/, storefront/, catalog/options/ | UUID, языки, направления, оформление, баннеры, подборки и фасеты |
| GET categories/ и categories/{id}/ | Категории и подкатегории |
| GET products/ и products/{id}/ | Поиск, фильтрация, сортировка, пагинация, варианты, цены, остатки, изображения и таблица размеров в деталях |
| GET products/{id}/reviews/ | Опубликованные отзывы |
| GET/PUT/DELETE products/{id}/reviews/mine/, PUT/DELETE products/{id}/reviews/mine/photos/… | Отзыв и фото покупателя |
| GET favorites/, PUT/DELETE favorites/{product_id}/ | Избранное |
| GET checkout/options/, GET/POST orders/, GET orders/{id}/ | Доставка, самовывоз, оплата и собственные заказы |
| GET orders/{id}/timeline/ | История собственного заказа без внутренних примечаний и платёжных подтверждений. ID берётся из поля id в ответе заказа |
| auth/session/, auth/telegram/, auth/oidc/…, auth/welcome/, auth/logout/, auth/preferences/ | Покупательская сессия и настройки языка и уведомлений |

`GET /api/store/` возвращает, например, `{"id":"114e5d0b-d1b3-46ee-9b62-7838beecaa15","languages":["ru","uz"],"directions":["women"]}`. До провижининга `id` равен `null`. Корзина остаётся в браузере и в развёрнутом магазине привязана к UUID. Для восстановления после обрыва связи GET /api/orders/receipt/ принимает Idempotency-Key в заголовке и возвращает только заказ текущего покупателя, если он уже создан. Checkout требует UUID в `Idempotency-Key` и сверяет цены, остатки и параметры доставки.

## Seller API v1

Префикс `/api/seller/v1/`. Cookies клиента и админки не авторизуют этот API. Seller SPA использует тот же origin, что и API.

1. `GET session/` возвращает `{"employee":null,"csrf_token":"…"}` для гостя.
2. `POST login/` с `{"username":"employee","password":"…"}` и `X-CSRFToken`. Ответ содержит сотрудника, список действующих permissions и новый CSRF-токен.
3. Сохраняйте последний CSRF-токен из ответа в памяти и передавайте в `X-CSRFToken` для всех небезопасных методов. Cookie сессии устанавливает сервер. `POST logout/` отзывает текущую сессию. `POST sessions/revoke/` отзывает все сессии текущего сотрудника.

| Маршруты | Назначение |
| --- | --- |
| settings/, brand/ | GET/PATCH конфигурации, оформление, направления в brand.audiences |
| categories/, products/, variants/, images/, size-charts/ | GET/POST коллекции, GET/PATCH по ID, без удаления исторических записей |
| promotions/, collections/ | GET/POST и GET/PATCH по ID, архивирование через is_published |
| reviews/, review-photos/{id}/ | GET и GET/PATCH отзыва по ID, решение модератора, ответ магазина и авторизованное чтение фото |
| variants/{id}/price/, variants/{id}/stock/ | POST цены и корректировки остатка с причиной |
| orders/, orders/{id}/ | GET и фильтрация заказов по статусу |
| orders/{id}/transition/, orders/{id}/refund/, orders/{id}/reconciliation/ | POST переходов, подтверждения оплаты, ручных возвратов и сверки |
| reports/financial/?start=…&end=… | GET отчёта за полуоткрытый интервал с часовыми поясами |
| staff/, staff/{id}/roles/ | GET списка, POST назначений уже заведённым сотрудникам |
| orders/{id}/audit/, orders/{id}/financial/, audit/roles/, audit/inventory/ | GET авторизованной истории и финансовых записей |

Коллекции возвращают `count`, `next`, `previous`, `results`. Используйте `page` и `page_size` (максимум 100). DELETE images/{id}/ исключает фотографию из галереи, файл сохраняется в томе. Изменения ресурсов требуют `If-Match` со значением `ETag` из GET или предыдущего PATCH. Пример PATCH `{"is_published":false}`. Устаревший тег возвращает 412. Для переходов, цены, остатков, назначений, возвратов и сверки передавайте UUID в `Idempotency-Key`. Для остатков передавайте `{"expected":12,"stock":10,"reason":"count"}`. Для перехода передавайте `{"operation":"confirmed"}`. Смена полезной нагрузки с тем же UUID возвращает 409. Отчёт возвращает до 100 записей в каждой очереди и отдельные полные счётчики. Денежные суммы передаются строками с двумя десятичными знаками, валюта UZS. Неизвестные суммы возвращаются как null. Ошибки имеют `code` и, для валидации полей, `fields`.

### Дополнения Seller v1, Stage 17A–17C

- `GET identity/` возвращает UUID магазина и поддерживаемые RU/UZ. `orders/?search=MZ-123&active=true` ищет по номеру заказа без поиска по персональным данным. `variants/?max_stock=5` ограничивает остаток. Детали заказа возвращают доступные группы команд. Каждая команда заново проверяет права и состояние в доменном сервисе.
- `POST staff/{id}/telegram-invitation/` выдаёт владельцу одноразовое приглашение на 15 минут для существующей активной staff-учётки. `POST telegram/link/` требует Seller-сессию, CSRF, приглашение этого сотрудника и подписанный Telegram initData. `POST telegram/login/` обменивает подтверждённую личность на отдельную Seller-сессию, после проверки действующего локального сотрудника. Смена роли или отключение отзывает Seller-сессии.
- Gateway `/v1/store/{issue,redeem,route,notify}/` принимает серверное удостоверение отдельного магазина и его UUID. Билет действует 45 секунд, связан с Store UUID, Seller origin, Telegram ID и назначением. Сырые билеты передаются между серверами в теле запроса. Gateway проверяет подпись и срок initData по протоколу Telegram и погашает доказательство и билет однократно. Бот проверяет текущий доступ через `telegram/summary/` с серверным удостоверением. Уведомление несёт только номер заказа и переход в Seller.
- Сборка Seller не содержит fixture-доступов. Gateway работает с независимой PostgreSQL. Стенд использует только транспорт-заглушку. Реальные Telegram-доставка, настройка BotFather и ручная приёмка отложены. Seller Web доступен через существующий вход без Gateway.
