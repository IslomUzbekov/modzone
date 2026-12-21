import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { ApiError, api, query } from "./api";
import type { Employee, Page } from "./api";

export type Language = "ru" | "uz";
export const LanguageContext = createContext<Language>("ru");
export function useText() {
  const language = useContext(LanguageContext);
  return (ru: string, uz: string) => (language === "ru" ? ru : uz);
}
export const allowed = (employee: Employee, ...codes: string[]) =>
  codes.every((code) => employee.capabilities.includes("store." + code));

export function useRequest<T>(path: string | null) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{
    key: string;
    data?: T;
    etag?: string | null;
    error?: unknown;
  }>();
  const key = (path ?? "") + ":" + version;
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api.request<T>(path, { signal: controller.signal }).then(
      (result) => {
        if (!controller.signal.aborted) setState({ key, ...result });
      },
      (error) => {
        if (!controller.signal.aborted) setState({ key, error });
      },
    );
    return () => controller.abort();
  }, [path, key]);
  return {
    ...(state?.key === key ? state : undefined),
    reload: () => setVersion((value) => value + 1),
  };
}

export function ErrorText({ error }: { error: unknown }) {
  const t = useText();
  const detail = error instanceof ApiError ? error : undefined;
  const message =
    detail?.status === 412
      ? t(
          "Запись уже изменена. Обновите её перед повторным редактированием.",
          "Yozuv o‘zgargan. Qayta tahrirlashdan oldin yangilang.",
        )
      : detail?.status === 409
        ? t(
            "Операция отклонена. Проверьте состояние записи.",
            "Amal rad etildi. Yozuv holatini tekshiring.",
          )
        : detail?.status === 403
          ? t(
              "Недостаточно прав или сессия недействительна.",
              "Ruxsat yo‘q yoki sessiya yaroqsiz.",
            )
          : detail?.status === 400
            ? t(
                "Проверьте введённые значения.",
                "Kiritilgan qiymatlarni tekshiring.",
              )
            : detail?.code === "invalid_credentials"
              ? t(
                  "Неверные данные для входа.",
                  "Kirish ma’lumotlari noto‘g‘ri.",
                )
              : detail?.status === 0 || (detail?.status ?? 0) >= 500
                ? t(
                    "Ответ не получен. Проверьте состояние. Повтор той же операции сохранит её ключ.",
                    "Javob olinmadi. Holatni tekshiring. Ayni amal o‘sha kalit bilan takrorlanadi.",
                  )
                : t("Запрос не выполнен.", "So‘rov bajarilmadi.");
  return (
    <p className="error" role="alert">
      {message}
      {detail?.fields && <small>{JSON.stringify(detail.fields)}</small>}
    </p>
  );
}

export function State({
  error,
  retry,
}: {
  error?: unknown;
  retry: () => void;
}) {
  const t = useText();
  return error ? (
    <div className="state">
      <ErrorText error={error} />
      <button onClick={retry}>{t("Повторить", "Qayta urinish")}</button>
    </div>
  ) : (
    <p className="state" role="status">
      {t("Загрузка…", "Yuklanmoqda…")}
    </p>
  );
}

export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const t = useText();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="panel-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header className="dialog-title">
        <h2 id="panel-title">{title}</h2>
        <button
          type="button"
          onClick={close}
          aria-label={t("Закрыть", "Yopish")}
        >
          ×
        </button>
      </header>
      {children}
    </dialog>
  );
}

export type Row = Record<string, unknown>;
export type Field = {
  name: string;
  label: string;
  kind?:
    | "text"
    | "number"
    | "decimal"
    | "checkbox"
    | "textarea"
    | "file"
    | "select"
    | "ids"
    | "codes"
    | "json"
    | "datetime"
    | "date";
  options?: readonly (string | readonly [string, string])[];
  required?: boolean;
};
export const display = (value: unknown) =>
  value == null || value === ""
    ? "—"
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);

export function RecordFields({
  fields,
  initial,
}: {
  fields: Field[];
  initial: Row;
}) {
  return (
    <div className="field-grid">
      {fields.map((field) => {
        const initialValue = initial[field.name];
        const value =
          initialValue == null
            ? ""
            : field.kind === "datetime"
              ? String(initialValue).slice(0, 16)
              : (field.kind === "ids" || field.kind === "codes") &&
                  Array.isArray(initialValue)
                ? initialValue.join(", ")
                : typeof initialValue === "object"
                  ? JSON.stringify(initialValue, null, 2)
                  : String(initialValue);
        return (
          <label
            key={field.name}
            className={
              ["textarea", "json"].includes(field.kind ?? "")
                ? "wide"
                : undefined
            }
          >
            {field.kind === "checkbox" ? (
              <span className="check">
                <input
                  type="checkbox"
                  name={field.name}
                  defaultChecked={Boolean(initialValue)}
                />
                {field.label}
              </span>
            ) : (
              <>
                {field.label}
                {field.kind === "select" ? (
                  <select
                    name={field.name}
                    defaultValue={value}
                    required={field.required}
                  >
                    <option value="">—</option>
                    {field.options?.map((item) =>
                      typeof item === "string" ? (
                        <option value={item} key={item}>
                          {item}
                        </option>
                      ) : (
                        <option value={item[0]} key={item[0]}>
                          {item[1]}
                        </option>
                      ),
                    )}
                  </select>
                ) : field.kind === "textarea" || field.kind === "json" ? (
                  <textarea
                    name={field.name}
                    defaultValue={value}
                    required={field.required}
                    rows={field.kind === "json" ? 4 : 3}
                  />
                ) : (
                  <input
                    name={field.name}
                    defaultValue={field.kind === "file" ? undefined : value}
                    type={
                      field.kind === "decimal"
                        ? "number"
                        : field.kind === "datetime"
                          ? "datetime-local"
                          : field.kind === "number" ||
                              field.kind === "file" ||
                              field.kind === "date"
                            ? field.kind
                            : "text"
                    }
                    step={field.kind === "decimal" ? "0.01" : undefined}
                    required={field.required}
                    accept={field.kind === "file" ? "image/*" : undefined}
                  />
                )}
              </>
            )}
          </label>
        );
      })}
    </div>
  );
}

export function formPayload(
  form: HTMLFormElement,
  fields: Field[],
  initial: Row,
) {
  const data = new FormData(form);
  const values: Row = {};
  let upload = false;
  for (const field of fields) {
    const item = data.get(field.name);
    if (field.kind === "file") {
      if (item instanceof File && item.size) {
        values[field.name] = item;
        upload = true;
      }
      continue;
    }
    const raw = String(item ?? "").trim();
    if (
      !raw &&
      !["checkbox", "text", "textarea", "select", "ids", "codes"].includes(
        field.kind ?? "text",
      )
    ) {
      if (field.name === "compare_at_price" && initial[field.name] != null)
        values[field.name] = null;
      continue;
    }
    values[field.name] =
      field.kind === "checkbox"
        ? data.has(field.name)
        : field.kind === "json"
          ? JSON.parse(raw)
          : field.kind === "datetime"
            ? new Date(raw).toISOString()
            : field.kind === "codes"
              ? raw
                  .split(",")
                  .map((value) => value.trim())
                  .filter(Boolean)
              : field.kind === "ids"
                ? raw
                  ? raw
                      .split(",")
                      .map((value) => value.trim())
                      .filter(Boolean)
                      .map((value) => {
                        if (
                          !/^\d+$/.test(value) ||
                          !Number.isSafeInteger(Number(value))
                        )
                          throw new ApiError(400, "invalid_ids");
                        return Number(value);
                      })
                  : []
                : field.kind === "number"
                  ? Number(raw)
                  : field.name === "parent" && !raw
                    ? null
                    : raw;
  }
  if (!upload) return values;
  const multipart = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (Array.isArray(value))
      value.forEach((item) => multipart.append(key, String(item)));
    else
      multipart.append(
        key,
        value instanceof File ? value : String(value ?? ""),
      );
  }
  return multipart;
}

function ChartEditor({ initial }: { initial: Row }) {
  const t = useText();
  const [columns, setColumns] = useState<string[]>(() =>
    Array.isArray(initial.columns) ? initial.columns.map(String) : [""],
  );
  const [rows, setRows] = useState<string[][]>(() =>
    Array.isArray(initial.rows)
      ? initial.rows.map((row) => (Array.isArray(row) ? row.map(String) : []))
      : [[""]],
  );
  return (
    <section>
      <h3>{t("Размеры и измерения", "O\u2018lchamlar va o\u2018lchovlar")}</h3>
      <input type="hidden" name="columns" value={JSON.stringify(columns)} />
      <input type="hidden" name="rows" value={JSON.stringify(rows)} />
      <div className="field-grid">
        {columns.map((column, index) => (
          <label key={index}>
            {t("Столбец", "Ustun")} {index + 1}
            <input
              value={column}
              required
              onChange={(event) =>
                setColumns((values) =>
                  values.map((value, position) =>
                    position === index ? event.target.value : value,
                  ),
                )
              }
            />
          </label>
        ))}
      </div>
      <div className="toolbar">
        <button
          type="button"
          disabled={columns.length >= 8}
          onClick={() => {
            setColumns((values) => [...values, ""]);
            setRows((values) => values.map((row) => [...row, ""]));
          }}
        >
          {t("Добавить столбец", "Ustun qo\u2018shish")}
        </button>
        <button
          type="button"
          disabled={columns.length <= 1}
          onClick={() => {
            setColumns((values) => values.slice(0, -1));
            setRows((values) => values.map((row) => row.slice(0, -1)));
          }}
        >
          {t("Убрать последний столбец", "Oxirgi ustunni olib tashlash")}
        </button>
      </div>
      {rows.map((row, rowIndex) => (
        <div className="field-grid" key={rowIndex}>
          {columns.map((column, colIndex) => (
            <label key={colIndex}>
              {rowIndex + 1} · {column || colIndex + 1}
              <input
                value={row[colIndex] ?? ""}
                required
                onChange={(event) => {
                  setRows((values) =>
                    values.map((entry, index) =>
                      index === rowIndex
                        ? columns.map((_, position) =>
                            position === colIndex
                              ? event.target.value
                              : (entry[position] ?? ""),
                          )
                        : entry,
                    ),
                  );
                }}
              />
            </label>
          ))}
        </div>
      ))}
      <div className="toolbar">
        <button
          type="button"
          disabled={rows.length >= 40}
          onClick={() =>
            setRows((values) => [...values, columns.map(() => "")])
          }
        >
          {t("Добавить строку", "Qator qo\u2018shish")}
        </button>
        <button
          type="button"
          disabled={rows.length <= 1}
          onClick={() => setRows((values) => values.slice(0, -1))}
        >
          {t("Убрать последнюю строку", "Oxirgi qatorni olib tashlash")}
        </button>
      </div>
    </section>
  );
}

export function ActionForm({
  fields,
  initial = {},
  save,
  label,
  chart,
}: {
  fields: Field[];
  initial?: Row;
  save: (data: Row | FormData) => Promise<void>;
  label?: string;
  chart?: boolean;
}) {
  const t = useText();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await save(
        formPayload(
          event.currentTarget,
          chart
            ? [
                ...fields,
                { name: "columns", label: "", kind: "json" },
                { name: "rows", label: "", kind: "json" },
              ]
            : fields,
          initial,
        ),
      );
    } catch (error) {
      setError(error);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return (
    <form className="edit-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <RecordFields fields={fields} initial={initial} />
        {chart && <ChartEditor initial={initial} />}
      </fieldset>
      {error != null && <ErrorText error={error} />}
      <footer className="form-actions">
        <button className="primary" disabled={busy}>
          {busy
            ? t("Сохраняем…", "Saqlanmoqda…")
            : (label ?? t("Сохранить", "Saqlash"))}
        </button>
      </footer>
    </form>
  );
}

export function Table({
  headers,
  children,
}: {
  headers: string[];
  children: ReactNode;
}) {
  return (
    <div className="table-wrap" tabIndex={0}>
      <table>
        <thead>
          <tr>
            {headers.map((title) => (
              <th key={title} scope="col">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function List<T extends { id: number }>({
  endpoint,
  params = {},
  headers,
  row,
  search,
  revision = 0,
}: {
  endpoint: string;
  params?: Record<string, string | number | undefined>;
  headers: string[];
  row: (item: T) => ReactNode;
  search?: boolean;
  revision?: number;
}) {
  const t = useText();
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState("");
  const suffix = JSON.stringify(params);
  const [lastFilter, setLastFilter] = useState(suffix);
  if (lastFilter !== suffix) {
    setLastFilter(suffix);
    setPage(1);
  }
  const response = useRequest<Page<T>>(
    query(endpoint, {
      ...params,
      search: filter,
      page,
      page_size: 15,
      _r: revision,
    }),
  );
  return (
    <>
      {search && (
        <form
          className="toolbar"
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setFilter(term.trim());
          }}
        >
          <input
            type="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            aria-label={t("Поиск", "Qidirish")}
            placeholder={t("Поиск", "Qidirish")}
          />
          <button>{t("Найти", "Topish")}</button>
        </form>
      )}
      {response.data ? (
        response.data.results.length ? (
          <>
            <Table headers={headers}>
              {response.data.results.map((item) => (
                <tr key={item.id}>{row(item)}</tr>
              ))}
            </Table>
            <div className="pagination">
              <span>
                {t("Записей", "Yozuvlar")} · {response.data.count}
              </span>
              <button
                disabled={!response.data.previous}
                onClick={() => setPage((value) => value - 1)}
              >
                {t("Назад", "Orqaga")}
              </button>
              <button
                disabled={!response.data.next}
                onClick={() => setPage((value) => value + 1)}
              >
                {t("Далее", "Keyingi")}
              </button>
            </div>
          </>
        ) : (
          <p className="state">{t("Записей пока нет", "Yozuvlar yo‘q")}</p>
        )
      ) : (
        <State error={response.error} retry={response.reload} />
      )}
    </>
  );
}
