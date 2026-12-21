import { useState } from "react";
import { api } from "./api";
import type { Employee, Page } from "./api";
import {
  ActionForm,
  Dialog,
  List,
  State,
  allowed,
  display,
  useRequest,
  useText,
} from "./ui";
import type { Field, Row } from "./ui";

type Item = Row & { id: number };
type Text = ReturnType<typeof useText>;
type Spec = {
  endpoint: string;
  model: string;
  title: string;
  fields: Field[];
  params?: Record<string, number>;
  initial?: Row;
  createFields?: Field[];
  noCreate?: boolean;
  search?: boolean;
};

const input = (
  name: string,
  label: string,
  kind: Field["kind"] = "text",
  required = false,
): Field => ({ name, label, kind, required });
const select = (
  name: string,
  label: string,
  options: Field["options"],
  required = false,
): Field => ({ name, label, kind: "select", options, required });
const names = (t: Text) => [
  input("name", t("Название RU", "Nomi RU")),
  input("name_uz", t("Название UZ", "Nomi UZ")),
];
const photo = (source: unknown) =>
  typeof source === "string" &&
  /^\/(media|api\/seller\/v1\/review-photos)\//.test(source)
    ? source
    : undefined;
const titleOf = (row: Item) =>
  String(row.name || row.name_uz || row.sku || "#" + row.id);
const prices = (t: Text) => [
  input("price", t("Цена, UZS", "Narx, UZS"), "decimal", true),
  input(
    "compare_at_price",
    t("Цена до скидки", "Chegirmadan oldingi narx"),
    "decimal",
  ),
];

function Editor({
  spec,
  employee,
  productSelect,
}: {
  spec: Spec;
  employee: Employee;
  productSelect?: (id: number) => void;
}) {
  const t = useText();
  const [chosen, setChosen] = useState<number | "new">();
  const [revision, setRevision] = useState(0);
  const isNew = chosen === "new";
  const path = typeof chosen === "number" ? spec.endpoint + chosen + "/" : null;
  const response = useRequest<Item>(path);
  const create =
    !spec.noCreate &&
    allowed(
      employee,
      spec.model === "chart" ? "change_product" : "add_" + spec.model,
    ) &&
    (spec.model !== "productvariant" ||
      allowed(employee, "change_variant_price"));
  const update = allowed(
    employee,
    "change_" + (spec.model === "chart" ? "product" : spec.model),
  );
  const finish = () => {
    setChosen(undefined);
    setRevision((value) => value + 1);
  };
  return (
    <section>
      <div className="toolbar">
        <h2>{spec.title}</h2>
        {create && (
          <button className="primary" onClick={() => setChosen("new")}>
            {t("Добавить", "Qo‘shish")}
          </button>
        )}
      </div>
      <List<Item>
        endpoint={spec.endpoint}
        params={spec.params}
        search={spec.search}
        revision={revision}
        headers={[
          t("Запись", "Yozuv"),
          t("Данные", "Ma’lumot"),
          t("Действие", "Amal"),
        ]}
        row={(row) => (
          <>
            <td>
              {photo(row.image) && (
                <img className="media-thumb" src={photo(row.image)} alt="" />
              )}{" "}
              {titleOf(row)}
            </td>
            <td>{display(row.status ?? row.slug ?? row.color ?? row.kind)}</td>
            <td>
              {productSelect && (
                <button
                  className="text-action"
                  onClick={() => productSelect(row.id)}
                >
                  {t("Варианты и фото", "Variantlar va suratlar")}
                </button>
              )}
              <button className="text-action" onClick={() => setChosen(row.id)}>
                {t("Открыть", "Ochish")}
              </button>
            </td>
          </>
        )}
      />
      {chosen !== undefined && (
        <Dialog title={spec.title} close={() => setChosen(undefined)}>
          {response.data?.text != null && <p>{display(response.data.text)}</p>}
          {(
            response.data?.photos as { id: number; url: string }[] | undefined
          )?.map((item) => (
            <a key={item.id} href={photo(item.url)}>
              <img
                className="media-thumb"
                src={photo(item.url)}
                alt={t("Фото отзыва", "Sharh surati")}
              />
            </a>
          ))}
          {response.data || isNew ? (
            update || isNew ? (
              <ActionForm
                key={chosen + ":" + response.etag}
                fields={
                  isNew ? (spec.createFields ?? spec.fields) : spec.fields
                }
                initial={isNew ? spec.initial : response.data}
                chart={spec.model === "chart"}
                save={async (data) => {
                  if (!isNew && (!path || !response.etag)) return;
                  await api.request(path ?? spec.endpoint, {
                    method: isNew ? "POST" : "PATCH",
                    data,
                    etag: response.etag ?? undefined,
                  });
                  finish();
                }}
              />
            ) : (
              <dl>
                {spec.fields.map((field) => (
                  <div key={field.name}>
                    <dt>{field.label}</dt>
                    <dd>{display(response.data?.[field.name])}</dd>
                  </div>
                ))}
              </dl>
            )
          ) : (
            <State error={response.error} retry={response.reload} />
          )}
          {path &&
            response.etag &&
            spec.model === "productimage" &&
            allowed(employee, "delete_productimage") && (
              <ActionForm
                fields={[]}
                label={t("Убрать фото из галереи", "Suratni olib tashlash")}
                save={async () => {
                  await api.request(path, {
                    method: "DELETE",
                    etag: response.etag ?? undefined,
                  });
                  finish();
                }}
              />
            )}
          {!isNew && response.data && (
            <button onClick={response.reload}>
              {t("Обновить запись", "Yozuvni yangilash")}
            </button>
          )}
        </Dialog>
      )}
    </section>
  );
}

export function Catalog({ employee }: { employee: Employee }) {
  const t = useText();
  const [section, setSection] = useState("products");
  const [product, setProduct] = useState<number>();
  const response = useRequest<Page<Item>>(
    allowed(employee, "view_category") ? "categories/?page_size=100" : null,
  );
  const categories = response.data?.results.map(
    (item) => [String(item.id), titleOf(item)] as const,
  );
  if (product) {
    const variant = [
      input("sku", t("Артикул", "Artikul"), "text", true),
      input("size", t("Размер", "O‘lcham")),
      input("color", t("Цвет", "Rang")),
      input("is_active", t("Активен", "Faol"), "checkbox"),
    ];
    const image = [
      input("image", t("Фотография", "Surat"), "file"),
      input("color", t("Цвет или пусто", "Rang yoki bo‘sh")),
      input("alt", t("Описание фото", "Surat tavsifi")),
      input("sort_order", t("Порядок", "Tartib"), "number"),
    ];

    const productInput = input(
      "product",
      t("ID товара", "Mahsulot ID"),
      "number",
      true,
    );
    return (
      <>
        <button onClick={() => setProduct(undefined)}>
          {t("К товарам", "Mahsulotlarga")}
        </button>
        {allowed(employee, "view_productvariant") && (
          <Editor
            employee={employee}
            spec={{
              endpoint: "variants/",
              model: "productvariant",
              title: t("Варианты", "Variantlar"),
              fields: variant,
              createFields: [productInput, ...variant, ...prices(t)],
              params: { product },
              initial: { product, is_active: true },
            }}
          />
        )}
        {allowed(employee, "view_productimage") && (
          <Editor
            employee={employee}
            spec={{
              endpoint: "images/",
              model: "productimage",
              title: t("Фотографии", "Suratlar"),
              fields: image,
              createFields: [
                productInput,
                ...image.map((f) =>
                  f.name === "image" ? { ...f, required: true } : f,
                ),
              ],
              params: { product },
              initial: { product, sort_order: 0 },
            }}
          />
        )}
        <Editor
          employee={employee}
          spec={{
            endpoint: "size-charts/",
            model: "chart",
            title: t("Таблица размеров", "O‘lcham jadvali"),
            fields: [],
            createFields: [productInput],
            params: { product },
            initial: { product, columns: ["Size"], rows: [["M"]] },
          }}
        />
        {allowed(employee, "view_productvariant", "change_variant_price") && (
          <Variants employee={employee} product={product} />
        )}
      </>
    );
  }
  return (
    <>
      <div className="toolbar">
        {allowed(employee, "view_product") && (
          <button onClick={() => setSection("products")}>
            {t("Товары", "Mahsulotlar")}
          </button>
        )}
        {allowed(employee, "view_category") && (
          <button
            onClick={() => {
              setSection("categories");
              response.reload();
            }}
          >
            {t("Категории", "Toifalar")}
          </button>
        )}
      </div>
      {section === "categories" || !allowed(employee, "view_product") ? (
        <Editor
          key="category"
          employee={employee}
          spec={{
            endpoint: "categories/",
            model: "category",
            title: t("Категории", "Toifalar"),
            search: true,
            fields: [
              ...names(t),
              input("slug", "Slug", "text", true),
              select("parent", t("Родитель", "Yuqori toifa"), categories),
            ],
          }}
        />
      ) : (
        <Editor
          key="product"
          employee={employee}
          productSelect={setProduct}
          spec={{
            endpoint: "products/",
            model: "product",
            title: t("Товары", "Mahsulotlar"),
            search: true,
            fields: [
              ...names(t),
              input("description", t("Описание RU", "Tavsif RU"), "textarea"),
              input(
                "description_uz",
                t("Описание UZ", "Tavsif UZ"),
                "textarea",
              ),
              select("category", t("Категория", "Toifa"), categories, true),
              select("audience", t("Направление", "Yo‘nalish"), [
                "women",
                "men",
                "children",
              ]),
              input(
                "is_published",
                t("Опубликовано", "Nashr qilingan"),
                "checkbox",
              ),
            ],
          }}
        />
      )}
    </>
  );
}

function Variants({
  employee,
  product,
}: {
  employee: Employee;
  product?: number;
}) {
  const t = useText();
  const stock = product === undefined;
  const [low, setLow] = useState(false);
  const [chosen, setChosen] = useState<Item>();
  const [revision, setRevision] = useState(0);
  const title = stock
    ? t("Остатки", "Qoldiqlar")
    : t("Цены и скидки", "Narxlar va chegirmalar");
  return (
    <section>
      <h2>{title}</h2>
      {stock && (
        <label className="check">
          <span>
            <input
              type="checkbox"
              checked={low}
              onChange={(e) => setLow(e.target.checked)}
            />{" "}
            {t("Остаток до 5", "Qoldiq 5 tagacha")}
          </span>
        </label>
      )}
      <List<Item>
        endpoint="variants/"
        params={{ product, max_stock: low ? 5 : undefined }}
        search
        revision={revision}
        headers={[
          t("Артикул", "Artikul"),
          t("Размер и цвет", "O‘lcham va rang"),
          t("Цена", "Narx"),
          t("Остаток", "Qoldiq"),
          t("Действие", "Amal"),
        ]}
        row={(row) => (
          <>
            <td>{titleOf(row)}</td>
            <td>
              {display(row.size)} · {display(row.color)}
            </td>
            <td>{display(row.price)}</td>
            <td>{display(row.stock_qty)}</td>
            <td>
              {allowed(
                employee,
                stock ? "adjust_variant_stock" : "change_variant_price",
              ) && (
                <button className="text-action" onClick={() => setChosen(row)}>
                  {t("Изменить", "O‘zgartirish")}
                </button>
              )}
            </td>
          </>
        )}
      />
      {chosen && (
        <Dialog
          title={title + " · " + titleOf(chosen)}
          close={() => setChosen(undefined)}
        >
          <ActionForm
            initial={stock ? { stock: chosen.stock_qty } : chosen}
            fields={
              stock
                ? [
                    input(
                      "stock",
                      t("Новый остаток", "Yangi qoldiq"),
                      "number",
                      true,
                    ),
                    select(
                      "reason",
                      t("Причина", "Sabab"),
                      [
                        ["count", t("Пересчёт", "Qayta sanash")],
                        ["receipt", t("Поступление", "Kirim")],
                        ["correction", t("Исправление", "Tuzatish")],
                      ],
                      true,
                    ),
                  ]
                : prices(t)
            }
            save={async (data) => {
              await api.request(
                "variants/" + chosen.id + (stock ? "/stock/" : "/price/"),
                {
                  method: "POST",
                  idempotent: true,
                  data: stock
                    ? { ...data, expected: chosen.stock_qty }
                    : {
                        compare_at_price: null,
                        ...data,
                        expected_price: chosen.price,
                        expected_compare_at_price: chosen.compare_at_price,
                      },
                },
              );
              setChosen(undefined);
              setRevision((value) => value + 1);
            }}
          />
        </Dialog>
      )}
    </section>
  );
}

export function Inventory({ employee }: { employee: Employee }) {
  const t = useText();
  const [history, setHistory] = useState(false);
  return (
    <>
      <Variants employee={employee} />
      {allowed(employee, "adjust_variant_stock") && (
        <section>
          <button
            onClick={() => setHistory((value) => !value)}
            aria-expanded={history}
          >
            {t("История остатков", "Qoldiq tarixi")}
          </button>
          {history && (
            <List<Item>
              endpoint="audit/inventory/"
              headers={[
                t("Дата", "Sana"),
                t("Вариант", "Variant"),
                t("Изменение", "O‘zgarish"),
              ]}
              row={(row) => (
                <>
                  <td>{display(row.created_at)}</td>
                  <td>{display(row.variant_id)}</td>
                  <td>{display(row.change)}</td>
                </>
              )}
            />
          )}
        </section>
      )}
    </>
  );
}

export function Marketing({ employee }: { employee: Employee }) {
  const t = useText();
  const [chosen, setChosen] = useState("promotions/");
  const entries: Spec[] = [
    {
      endpoint: "promotions/",
      model: "promotion",
      title: t("Акции и баннеры", "Aksiyalar va bannerlar"),
      search: true,
      fields: [
        ...names(t),
        input("subtitle", t("Подпись RU", "Sarlavha RU")),
        input("subtitle_uz", t("Подпись UZ", "Sarlavha UZ")),
        input("image", t("Фото", "Surat"), "file"),
        input("link", t("Ссылка", "Havola")),
        input("sort_order", t("Порядок", "Tartib"), "number"),
        input("starts_at", t("Начало", "Boshlanish"), "datetime"),
        input("ends_at", t("Конец", "Tugash"), "datetime"),
        input("is_published", t("Опубликовано", "Nashr qilindi"), "checkbox"),
      ],
    },
    {
      endpoint: "collections/",
      model: "storefrontcollection",
      title: t("Подборки", "To‘plamlar"),
      search: true,
      fields: [
        ...names(t),
        select(
          "kind",
          t("Тип", "Tur"),
          ["collection", "featured", "recommendations"],
          true,
        ),
        input(
          "products",
          t("ID товаров через запятую", "Mahsulot IDlari vergul bilan"),
          "ids",
        ),
        input("sort_order", t("Порядок", "Tartib"), "number"),
        input("is_published", t("Опубликовано", "Nashr qilindi"), "checkbox"),
        input("show_home", t("На главной", "Bosh sahifada"), "checkbox"),
      ],
    },
    {
      endpoint: "reviews/",
      model: "productreview",
      title: t("Отзывы", "Sharhlar"),
      noCreate: true,
      fields: [
        select(
          "status",
          t("Модерация", "Moderatsiya"),
          ["pending", "published", "rejected"],
          true,
        ),
        input(
          "seller_response",
          t("Ответ магазина", "Do‘kon javobi"),
          "textarea",
        ),
      ],
    },
  ].filter((spec) => allowed(employee, "view_" + spec.model));
  const current =
    entries.find((entry) => entry.endpoint === chosen) ?? entries[0];
  return (
    <>
      <div className="toolbar">
        {entries.map((entry) => (
          <button
            key={entry.endpoint}
            onClick={() => setChosen(entry.endpoint)}
          >
            {entry.title}
          </button>
        ))}
      </div>
      {current && (
        <Editor key={current.endpoint} spec={current} employee={employee} />
      )}
    </>
  );
}

function Config({
  endpoint,
  model,
  title,
  fields,
  employee,
}: {
  endpoint: string;
  model: string;
  title: string;
  fields: Field[];
  employee: Employee;
}) {
  const t = useText();
  const response = useRequest<Row>(endpoint);
  const [saved, setSaved] = useState(false);
  return (
    <section>
      <h2>{title}</h2>
      {response.data ? (
        allowed(employee, "change_" + model) ? (
          <ActionForm
            key={response.etag}
            fields={fields}
            initial={response.data}
            save={async (data) => {
              if (!response.etag) return;
              await api.request(endpoint, {
                method: "PATCH",
                data,
                etag: response.etag,
              });
              setSaved(true);
              response.reload();
            }}
          />
        ) : (
          <dl>
            {fields.map((field) => (
              <div key={field.name}>
                <dt>{field.label}</dt>
                <dd>{display(response.data?.[field.name])}</dd>
              </div>
            ))}
          </dl>
        )
      ) : (
        <State retry={response.reload} error={response.error} />
      )}
      {saved && <p role="status">{t("Сохранено", "Saqlandi")}</p>}
    </section>
  );
}

export function Settings({ employee }: { employee: Employee }) {
  const t = useText();
  const identity = useRequest<{ id: string; languages: string[] }>("identity/");
  return (
    <>
      {identity.data && (
        <p className="muted">
          {identity.data.id} · {identity.data.languages.join(" / ")}
        </p>
      )}
      {allowed(employee, "view_storefrontbrand") && (
        <Config
          employee={employee}
          endpoint="brand/"
          model="storefrontbrand"
          title={t("Оформление витрины", "Vitrina bezagi")}
          fields={[
            ...names(t).slice(0, 1),
            input("logo", t("Логотип", "Logotip"), "file"),
            input("tagline", t("Подпись RU", "Sarlavha RU")),
            input("tagline_uz", t("Подпись UZ", "Sarlavha UZ")),
            select(
              "theme_id",
              t("Тема", "Mavzu"),
              ["essential", "maison", "bloom", "urban", "natural"],
              true,
            ),
            input(
              "audiences",
              t(
                "Направления через запятую: women, men, children",
                "Yo‘nalishlar: women, men, children",
              ),
              "codes",
            ),
            input("contact_phone", t("Телефон", "Telefon")),
            input("contact_address", t("Адрес", "Manzil")),
            input("contact_telegram", "Telegram"),
            input("contact_hours", t("Часы работы", "Ish vaqti")),
            input("contact_terms", t("Условия", "Shartlar"), "textarea"),
            input("show_categories", t("Категории", "Toifalar"), "checkbox"),
            input("show_new", t("Новинки", "Yangiliklar"), "checkbox"),
            input("show_best", t("Популярное", "Ommabop"), "checkbox"),
            input("show_deals", t("Скидки", "Chegirmalar"), "checkbox"),
          ]}
        />
      )}
      {allowed(employee, "view_storesettings") && (
        <Config
          employee={employee}
          endpoint="settings/"
          model="storesettings"
          title={t("Получение и оплата", "Olish va to‘lov")}
          fields={[
            input("pickup_enabled", t("Самовывоз", "Olib ketish"), "checkbox"),
            input(
              "pickup_details",
              t("Условия самовывоза", "Olib ketish shartlari"),
            ),
            select(
              "delivery_mode",
              t("Доставка", "Yetkazish"),
              ["disabled", "free", "fixed", "quote"],
              true,
            ),
            input("coverage", t("Зона доставки", "Yetkazish hududi")),
            input(
              "fixed_fee",
              t("Цена доставки", "Yetkazish narxi"),
              "decimal",
            ),
            input("transfer_enabled", t("Перевод", "O‘tkazma"), "checkbox"),
            input(
              "transfer_instructions",
              t("Инструкция по переводу", "O‘tkazma yo‘riqnomasi"),
              "textarea",
            ),
          ]}
        />
      )}
    </>
  );
}
