import { useState } from "react";
import { api, query } from "./api";
import type { Employee, Page } from "./api";
import {
  ActionForm,
  Dialog,
  List,
  State,
  Table,
  allowed,
  display,
  useRequest,
  useText,
} from "./ui";
import type { Field, Row } from "./ui";

type Entry = Row & { id: number };
type Order = Entry & {
  number: string;
  status: string;
  total: string | null;
  contact?: Record<string, string>;
  items?: Row[];
  operations?: Record<string, string[]>;
};
type Report = {
  total: Record<"incoming" | "outgoing" | "net" | "pending", string>;
  open_case_count: number;
  open_cases: (Entry & { order_id: number })[];
  unknown_incoming_count: number;
  uncertain_refunds: number;
};
const labels: Record<string, [string, string]> = {
  created: ["Новый", "Yangi"],
  awaiting: ["Ожидает", "Kutilmoqda"],
  confirmed: ["Подтверждён", "Tasdiqlangan"],
  preparing: ["Готовится", "Tayyorlanmoqda"],
  dispatched: ["Передан в доставку", "Yetkazishga berildi"],
  delivered: ["Получен", "Olindi"],
  cancelled: ["Отменён", "Bekor qilindi"],
  refused: ["Отказ", "Rad qilindi"],
  failed: ["Не доставлен", "Yetkazilmadi"],
  unpaid: ["Ожидает оплаты", "To‘lov kutilmoqda"],
  verified: ["Оплата подтверждена", "To‘lov tasdiqlandi"],
  refund_pending: ["Ожидает возврата", "Qaytarish kutilmoqda"],
  refunded: ["Возврат подтверждён", "Qaytarildi"],
  pickup: ["Самовывоз", "Olib ketish"],
  delivery: ["Доставка", "Yetkazish"],
  verify_payment: ["Подтвердить оплату", "To‘lovni tasdiqlash"],
  confirm_fee: ["Подтвердить доставку", "Yetkazish haqini tasdiqlash"],
  mark_attempted: ["Отметить попытку доставки", "Yetkazishga urinish"],
  record_expense: ["Записать расход", "Xarajatni yozish"],
  restock_return: ["Вернуть в остаток", "Qoldiqqa qaytarish"],
  request: ["Запросить возврат", "Qaytarishni so‘rash"],
  confirm: ["Подтвердить возврат", "Qaytarishni tasdiqlash"],
  mark_uncertain: ["Отметить неопределённость", "Noaniqlikni belgilash"],
  withdraw: ["Отозвать возврат", "Qaytarishni bekor qilish"],
  open: ["Открыть сверку", "Tekshiruv ochish"],
  record_late_transfer: ["Записать поздний перевод", "Kech o‘tkazmani yozish"],
  resolve: ["Закрыть сверку", "Tekshiruvni yopish"],
};
const statuses = Object.keys(labels).slice(0, 9);
const money = (value: unknown) =>
  value == null ? "—" : String(value) + " UZS";
function useLabel() {
  const t = useText();
  return (value: unknown) =>
    typeof value === "string" && labels[value]
      ? t(...labels[value])
      : display(value);
}
function period() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 30);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}
function reportPath(range: ReturnType<typeof period>) {
  const end = new Date(range.end + "T00:00:00+05:00");
  end.setUTCDate(end.getUTCDate() + 1);
  return query("reports/financial/", {
    start: range.start + "T00:00:00+05:00",
    end: end.toISOString(),
  });
}
function Metrics({ report }: { report: Report }) {
  const t = useText();
  return (
    <dl className="metrics">
      <div>
        <dt>{t("Подтверждённые поступления", "Tasdiqlangan tushum")}</dt>
        <dd>{money(report.total.incoming)}</dd>
      </div>
      <div>
        <dt>{t("Подтверждённые возвраты", "Tasdiqlangan qaytarish")}</dt>
        <dd>{money(report.total.outgoing)}</dd>
      </div>
      <div>
        <dt>{t("Чистое движение денег", "Sof pul harakati")}</dt>
        <dd>{money(report.total.net)}</dd>
      </div>
      <div>
        <dt>{t("Ожидают возврата", "Qaytarish kutilmoqda")}</dt>
        <dd>{money(report.total.pending)}</dd>
      </div>
      <div>
        <dt>{t("Открытые сверки", "Ochiq tekshiruvlar")}</dt>
        <dd>{report.open_case_count}</dd>
      </div>
    </dl>
  );
}

export function Overview({
  employee,
  openOrder,
}: {
  employee: Employee;
  openOrder: (id: number) => void;
}) {
  const t = useText();
  const label = useLabel();
  const orders = useRequest<Page<Order>>(
    allowed(employee, "view_order") ? "orders/?active=true&page_size=6" : null,
  );
  const recent = useRequest<Page<Order>>(
    allowed(employee, "view_order")
      ? "orders/?status=created&page_size=1"
      : null,
  );
  const stock = useRequest<Page<Entry>>(
    allowed(employee, "view_productvariant")
      ? "variants/?max_stock=5&page_size=5"
      : null,
  );
  const report = useRequest<Report>(
    allowed(employee, "view_financial_report") ? reportPath(period()) : null,
  );
  return (
    <>
      <dl className="metrics">
        {allowed(employee, "view_order") && (
          <>
            <div>
              <dt>{t("Новые заказы", "Yangi buyurtmalar")}</dt>
              <dd>{recent.data?.count ?? "—"}</dd>
            </div>
            <div>
              <dt>{t("Активные заказы", "Faol buyurtmalar")}</dt>
              <dd>{orders.data?.count ?? "—"}</dd>
            </div>
          </>
        )}
        {allowed(employee, "view_productvariant") && (
          <div>
            <dt>{t("Варианты с малым остатком", "Kam qolgan variantlar")}</dt>
            <dd>{stock.data?.count ?? "—"}</dd>
          </div>
        )}
      </dl>
      {allowed(employee, "view_financial_report") &&
        (report.data ? (
          <Metrics report={report.data} />
        ) : (
          <State error={report.error} retry={report.reload} />
        ))}
      {allowed(employee, "view_order") && (
        <section>
          <h2>{t("Последние активные заказы", "So‘nggi faol buyurtmalar")}</h2>
          {orders.data ? (
            <Table
              headers={[
                t("Заказ", "Buyurtma"),
                t("Статус", "Holat"),
                t("Сумма", "Summa"),
              ]}
            >
              {orders.data.results.map((row) => (
                <tr key={row.id}>
                  <td>
                    <button
                      className="text-action"
                      onClick={() => openOrder(row.id)}
                    >
                      {row.number}
                    </button>
                  </td>
                  <td>{label(row.status)}</td>
                  <td>{money(row.total)}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <State error={orders.error} retry={orders.reload} />
          )}
        </section>
      )}
      {stock.data && (
        <section>
          <h2>{t("Малый остаток", "Kam qoldiq")}</h2>
          <Table headers={[t("Артикул", "Artikul"), t("Остаток", "Qoldiq")]}>
            {stock.data.results.map((row) => (
              <tr key={row.id}>
                <td>{display(row.sku)}</td>
                <td>{display(row.stock_qty)}</td>
              </tr>
            ))}
          </Table>
        </section>
      )}
    </>
  );
}

export function Orders({
  employee,
  selected,
  openOrder,
}: {
  employee: Employee;
  selected?: number;
  openOrder: (id?: number) => void;
}) {
  const t = useText();
  const label = useLabel();
  const [status, setStatus] = useState("");
  const [revision, setRevision] = useState(0);
  return (
    <>
      <label className="toolbar">
        {t("Статус", "Holat")}
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t("Все статусы", "Barcha holatlar")}</option>
          {statuses.map((value) => (
            <option key={value} value={value}>
              {label(value)}
            </option>
          ))}
        </select>
      </label>
      <List<Order>
        endpoint="orders/"
        params={{ status }}
        revision={revision}
        search
        headers={[
          t("Заказ", "Buyurtma"),
          t("Статус", "Holat"),
          t("Оплата", "To‘lov"),
          t("Сумма", "Summa"),
          t("Получение", "Olish"),
        ]}
        row={(row) => (
          <>
            <td>
              <button className="text-action" onClick={() => openOrder(row.id)}>
                {row.number}
              </button>
            </td>
            <td>{label(row.status)}</td>
            <td>{label(row.payment_status)}</td>
            <td>{money(row.total)}</td>
            <td>{label(row.fulfillment)}</td>
          </>
        )}
      />
      {selected && (
        <OrderDetail
          key={selected}
          id={selected}
          employee={employee}
          close={() => openOrder()}
          changed={() => setRevision((value) => value + 1)}
        />
      )}
    </>
  );
}

function OrderDetail({
  id,
  employee,
  close,
  changed,
}: {
  id: number;
  employee: Employee;
  close: () => void;
  changed: () => void;
}) {
  const t = useText();
  const label = useLabel();
  const endpoint = "orders/" + id + "/";
  const state = useRequest<Order>(endpoint);
  const finance = useRequest<{ cases: Entry[]; refunds: Entry[] }>(
    allowed(employee, "reconcile_refund") ? endpoint + "financial/" : null,
  );
  const [action, setAction] = useState<{ area: string; operation: string }>();
  const [history, setHistory] = useState(false);
  const [revision, setRevision] = useState(0);
  const current = state.data;
  const amount: Field = {
    name: "amount",
    label: t("Сумма, UZS", "Summa, UZS"),
    kind: "decimal",
    required: true,
  };
  const reference: Field = {
    name: "reference",
    label: t("Номер подтверждения", "Tasdiq raqami"),
  };
  const reason: Field = {
    name: "reason",
    label: t("Причина", "Sabab"),
    required: true,
  };
  const fields: Field[] = [];
  if (action?.area === "transition") {
    fields.push({ name: "note", label: t("Примечание", "Izoh") });
    if (
      action.operation === "verify_payment" &&
      current?.payment_method === "transfer"
    )
      fields.push({ ...reference, name: "payment_reference", required: true });
    if (["confirm_fee", "record_expense"].includes(action.operation))
      fields.push(amount);
    if (action.operation === "restock_return")
      fields.push({
        name: "sellable_return",
        kind: "checkbox",
        label: t("Возврат годен к продаже", "Mahsulot sotuvga yaroqli"),
      });
  } else if (action?.area === "refund") {
    fields.push(reason);
    if (action.operation === "confirm") fields.push(amount, reference);
    if (action.operation === "withdraw")
      fields.push({
        name: "no_money_moved",
        kind: "checkbox",
        label: t("Деньги не переводились", "Pul o‘tkazilmagan"),
      });
  } else if (action) {
    fields.push(reason);
    if (action.operation === "open")
      fields.push({
        name: "category",
        label: t("Тип", "Tur"),
        kind: "select",
        options: [
          "cancelled_paid",
          "late_transfer",
          "missing_evidence",
          "uncertain_refund",
          "mismatch",
          "duplicate_reference",
          "failed_or_refused",
        ],
        required: true,
      });
    else
      fields.push({
        name: "case_id",
        label: t("Открытая сверка", "Ochiq tekshiruv"),
        kind: "select",
        options: finance.data?.cases
          .filter((item) => !item.resolved_at)
          .map(
            (row) =>
              [
                String(row.id),
                "#" + row.id + " " + display(row.category),
              ] as const,
          ),
        required: true,
      });
    if (action.operation === "record_late_transfer")
      fields.push(amount, { ...reference, required: true });
    if (action.operation === "resolve") fields.push(reference);
  }
  return (
    <Dialog title={current?.number ?? "#" + id} close={close}>
      {current ? (
        <>
          <p className="notice">
            {label(current.status)} · {label(current.payment_status)} ·{" "}
            {label(current.fulfillment)}
          </p>
          <dl className="metrics">
            <div>
              <dt>{t("Товары", "Mahsulotlar")}</dt>
              <dd>{money(current.subtotal)}</dd>
            </div>
            <div>
              <dt>{t("Доставка", "Yetkazish")}</dt>
              <dd>{money(current.delivery_fee)}</dd>
            </div>
            <div>
              <dt>{t("Итого", "Jami")}</dt>
              <dd>{money(current.total)}</dd>
            </div>
          </dl>
          {current.contact && (
            <p>{Object.values(current.contact).filter(Boolean).join(" · ")}</p>
          )}
          <Table
            headers={[
              t("Товар", "Mahsulot"),
              t("Кол-во", "Miqdor"),
              t("Сумма", "Summa"),
            ]}
          >
            {current.items?.map((row, index) => (
              <tr key={index}>
                <td>
                  {display(row.name)} · {display(row.color)} ·{" "}
                  {display(row.size)}
                </td>
                <td>{display(row.quantity)}</td>
                <td>{money(row.subtotal)}</td>
              </tr>
            ))}
          </Table>
          <div className="toolbar">
            {Object.entries(current.operations ?? {}).flatMap(
              ([area, options]) =>
                options.map((operation) => (
                  <button
                    key={area + operation}
                    onClick={() => setAction({ area, operation })}
                  >
                    {label(operation)}
                  </button>
                )),
            )}
          </div>
          {action && (
            <ActionForm
              key={action.area + action.operation}
              fields={fields}
              label={label(action.operation)}
              save={async (data) => {
                const payload = {
                  ...data,
                  operation: action.operation,
                  ...("amount" in data && action.area !== "transition"
                    ? { currency: "UZS" }
                    : {}),
                };
                await api.request(endpoint + action.area + "/", {
                  method: "POST",
                  data: payload,
                  idempotent: true,
                });
                setAction(undefined);
                state.reload();
                finance.reload();
                changed();
                setRevision((value) => value + 1);
              }}
            />
          )}
          {finance.data && (
            <section>
              <h3>{t("Возвраты и сверка", "Qaytarish va tekshiruv")}</h3>
              <Table
                headers={["ID", t("Состояние", "Holat"), t("Сумма", "Summa")]}
              >
                {[...finance.data.cases, ...finance.data.refunds].map(
                  (row, index) => (
                    <tr key={index}>
                      <td>{row.id}</td>
                      <td>{label(row.state ?? row.category)}</td>
                      <td>{money(row.amount)}</td>
                    </tr>
                  ),
                )}
              </Table>
            </section>
          )}
          <button
            onClick={() => setHistory((value) => !value)}
            aria-expanded={history}
          >
            {t("История заказа", "Buyurtma tarixi")}
          </button>
          {history && (
            <List<Entry>
              endpoint={endpoint + "audit/"}
              revision={revision}
              headers={[
                t("Дата", "Sana"),
                t("Событие", "Hodisa"),
                t("Сумма", "Summa"),
              ]}
              row={(row) => (
                <>
                  <td>{display(row.created_at)}</td>
                  <td>{label(row.kind)}</td>
                  <td>{money(row.amount)}</td>
                </>
              )}
            />
          )}
        </>
      ) : (
        <State error={state.error} retry={state.reload} />
      )}
    </Dialog>
  );
}
export function Finance({ openOrder }: { openOrder?: (id: number) => void }) {
  const t = useText();
  const [range, setRange] = useState(period);
  const report = useRequest<Report>(reportPath(range));
  return (
    <>
      <form
        className="toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setRange({
            start: String(form.get("start")),
            end: String(form.get("end")),
          });
        }}
      >
        <label>
          {t("С даты", "Boshlanish")}
          <input name="start" type="date" required defaultValue={range.start} />
        </label>
        <label>
          {t("По дату", "Tugash")}
          <input name="end" type="date" required defaultValue={range.end} />
        </label>
        <button>{t("Показать", "Ko‘rsatish")}</button>
      </form>
      {report.data ? (
        <>
          <Metrics report={report.data} />
          <section>
            <h2>{t("Очередь сверки", "Tekshiruv navbati")}</h2>
            <p>
              {t("Неизвестные поступления", "Noma’lum tushumlar")} ·{" "}
              {report.data.unknown_incoming_count} ·{" "}
              {t("Неясные возвраты", "Noaniq qaytarishlar")} ·{" "}
              {report.data.uncertain_refunds}
            </p>
            <Table
              headers={[
                t("Заказ", "Buyurtma"),
                t("Тип", "Tur"),
                t("Сумма", "Summa"),
              ]}
            >
              {report.data.open_cases.map((row) => (
                <tr key={row.id}>
                  <td>
                    {openOrder ? (
                      <button
                        className="text-action"
                        onClick={() => openOrder(row.order_id)}
                      >
                        #{row.order_id}
                      </button>
                    ) : (
                      "#" + row.order_id
                    )}
                  </td>
                  <td>{display(row.category)}</td>
                  <td>{money(row.amount)}</td>
                </tr>
              ))}
            </Table>
          </section>
        </>
      ) : (
        <State error={report.error} retry={report.reload} />
      )}
    </>
  );
}
