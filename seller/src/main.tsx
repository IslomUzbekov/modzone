import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { api } from "./api";
import type { Session } from "./api";
import { Catalog, Inventory, Marketing, Settings } from "./catalog";
import { Employees } from "./employees";
import { Finance, Orders, Overview } from "./orders";
import { ErrorText, LanguageContext, State, allowed, useText } from "./ui";
import type { Language } from "./ui";
import "./styles.css";

const routes = [
  "overview",
  "orders",
  "catalog",
  "inventory",
  "finance",
  "marketing",
  "staff",
  "settings",
] as const;
type Route = (typeof routes)[number];
function currentRoute() {
  const [page, order] = location.hash.replace(/^#\/?/, "").split("/");
  return {
    page: routes.includes(page as Route)
      ? (page as Route)
      : ("overview" as const),
    order:
      page === "orders" && /^[1-9]\d{0,14}$/.test(order ?? "")
        ? Number(order)
        : undefined,
  };
}
function readSetting<T extends string>(key: string, values: T[], initial: T) {
  try {
    return (
      values.find((value) => value === localStorage.getItem(key)) ?? initial
    );
  } catch {
    return initial;
  }
}
function setSetting(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Preference remains in memory. */
  }
}
type Telegram = { initData: string; ready?: () => void; expand?: () => void };
const telegram = () =>
  (window as Window & { Telegram?: { WebApp?: Telegram } }).Telegram?.WebApp;
function Brand() {
  return (
    <div className="brand">
      <strong aria-hidden="true">M</strong>
      <span>Modzone Seller</span>
    </div>
  );
}

function Seller({ preferences }: { preferences: React.ReactNode }) {
  const t = useText();
  const [route, routeTo] = useState(currentRoute);
  const [session, setSession] = useState<Session>();
  const [error, problem] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const attempted = useRef(false);
  async function refresh() {
    problem(undefined);
    try {
      setSession(await api.session());
    } catch (error) {
      problem(error);
    }
  }
  useEffect(() => {
    const sync = () => routeTo(currentRoute());
    api.onExpired = () => {
      setSession(undefined);
      void refresh();
    };
    window.addEventListener("hashchange", sync);
    void refresh();
    return () => {
      window.removeEventListener("hashchange", sync);
      api.onExpired = undefined;
    };
  }, []);
  const enabled = Boolean(session?.telegram_available);
  const sdk = Boolean(session?.telegram_sdk);
  const employee = session?.employee;
  async function enter(path: "login/" | "telegram/login/", body: object) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    problem(undefined);
    try {
      setSession(await api.authenticate(path, body));
    } catch (error) {
      problem(error);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!enabled) return;
    function begin() {
      const app = telegram();
      if (!app?.initData) return;
      app.ready?.();
      app.expand?.();
      if (!employee && !attempted.current) {
        attempted.current = true;
        void enter("telegram/login/", { init_data: app.initData });
      }
    }
    if (telegram()) {
      begin();
      return;
    }
    if (!sdk) return;
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-web-app.js";
    script.async = true;
    script.addEventListener("load", begin);
    document.head.append(script);
    return () => {
      script.removeEventListener("load", begin);
      script.remove();
    };
  }, [enabled, employee, sdk]);
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    event.currentTarget.reset();
    await enter("login/", {
      username: data.get("username"),
      password: data.get("password"),
    });
  }
  async function logout(all: boolean) {
    try {
      await api.signOut(all);
      await refresh();
    } catch (error) {
      problem(error);
    }
  }
  if (!session)
    return (
      <main className="login">
        <Brand />
        <State error={error} retry={() => void refresh()} />
      </main>
    );
  if (!employee)
    return (
      <main className="login">
        <Brand />
        {preferences}
        <h1>{t("Вход сотрудника", "Xodim kirishi")}</h1>
        <form onSubmit={(event) => void login(event)}>
          <label>
            {t("Пользователь", "Foydalanuvchi")}
            <input name="username" autoComplete="username" required />
          </label>
          <label>
            {t("Пароль", "Parol")}
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <button className="primary" disabled={busy}>
            {busy ? t("Вход…", "Kirilmoqda…") : t("Войти", "Kirish")}
          </button>
        </form>
        {error != null && <ErrorText error={error} />}
      </main>
    );
  const nav = [
    ["overview", t("Обзор", "Umumiy"), true],
    ["orders", t("Заказы", "Buyurtmalar"), allowed(employee, "view_order")],
    [
      "catalog",
      t("Каталог", "Katalog"),
      allowed(employee, "view_product") || allowed(employee, "view_category"),
    ],
    [
      "inventory",
      t("Остатки", "Qoldiq"),
      allowed(employee, "view_productvariant"),
    ],
    [
      "finance",
      t("Финансы", "Moliya"),
      allowed(employee, "view_financial_report"),
    ],
    [
      "marketing",
      t("Маркетинг", "Marketing"),
      ["promotion", "storefrontcollection", "productreview"].some((name) =>
        allowed(employee, "view_" + name),
      ),
    ],
    ["staff", t("Команда", "Jamoa"), allowed(employee, "assign_store_roles")],
    [
      "settings",
      t("Настройки", "Sozlamalar"),
      allowed(employee, "view_storesettings") ||
        allowed(employee, "view_storefrontbrand"),
    ],
  ] as const;
  const page =
    nav.find(([key, , visible]) => key === route.page && visible) ?? nav[0];
  const openOrder = (id?: number) => {
    location.hash = "/orders" + (id ? "/" + id : "");
  };
  const screens = {
    overview: <Overview employee={employee} openOrder={openOrder} />,
    orders: (
      <Orders
        employee={employee}
        openOrder={openOrder}
        selected={route.order}
      />
    ),
    catalog: <Catalog employee={employee} />,
    inventory: <Inventory employee={employee} />,
    finance: (
      <Finance
        openOrder={allowed(employee, "view_order") ? openOrder : undefined}
      />
    ),
    marketing: <Marketing employee={employee} />,
    staff: <Employees employee={employee} telegram={enabled} />,
    settings: <Settings employee={employee} />,
  };
  return (
    <div className="shell">
      <aside className="sidebar">
        <Brand />
        <nav aria-label={t("Разделы", "Bo‘limlar")}>
          {nav
            .filter(([, , visible]) => visible)
            .map(([id, label]) => (
              <a
                href={"#/" + id}
                key={id}
                aria-current={page[0] === id ? "page" : undefined}
              >
                {label}
              </a>
            ))}
        </nav>
      </aside>
      <div className="workspace">
        <header className="top">
          <Brand />
          <span className="identity">{employee.username}</span>
          <div className="top-actions">
            {preferences}
            <button onClick={() => void logout(false)}>
              {t("Выйти", "Chiqish")}
            </button>
          </div>
        </header>
        <main key={page[0]} className="work">
          <h1>{page[1]}</h1>
          {error != null && <ErrorText error={error} />}
          {screens[page[0]]}
          <section>
            <details>
              <summary>{t("Мой доступ", "Mening kirishim")}</summary>
              <button onClick={() => void logout(true)}>
                {t("Отозвать все сессии", "Barcha sessiyalarni bekor qilish")}
              </button>
              {enabled && telegram()?.initData && (
                <form
                  className="toolbar"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const data = new FormData(form);
                    const app = telegram();
                    if (!app?.initData) return;
                    try {
                      await api.request("telegram/link/", {
                        method: "POST",
                        data: {
                          invitation: data.get("invitation"),
                          init_data: app.initData,
                        },
                      });
                      form.reset();
                      await refresh();
                    } catch (error) {
                      problem(error);
                    }
                  }}
                >
                  <input
                    name="invitation"
                    autoComplete="off"
                    aria-label={t("Приглашение", "Taklif")}
                    required
                  />
                  <button>{t("Привязать Telegram", "Telegramni ulash")}</button>
                </form>
              )}
            </details>
          </section>
        </main>
      </div>
    </div>
  );
}

function App() {
  const [language, setLanguage] = useState<Language>(() =>
    readSetting("seller-language", ["ru", "uz"], "ru"),
  );
  const [mode, setMode] = useState(() =>
    readSetting("seller-mode", ["light", "dark"], "light"),
  );
  useEffect(() => {
    document.documentElement.lang = language;
    setSetting("seller-language", language);
  }, [language]);
  useEffect(() => {
    document.documentElement.dataset.mode = mode;
    setSetting("seller-mode", mode);
  }, [mode]);
  return (
    <LanguageContext.Provider value={language}>
      <Seller
        preferences={
          <>
            <button
              onClick={() =>
                setLanguage((value) => (value === "ru" ? "uz" : "ru"))
              }
            >
              {language === "ru" ? "UZ" : "RU"}
            </button>
            <button
              onClick={() =>
                setMode((value) => (value === "light" ? "dark" : "light"))
              }
            >
              {mode === "light"
                ? language === "ru"
                  ? "Тёмная тема"
                  : "Qorong‘i mavzu"
                : language === "ru"
                  ? "Светлая тема"
                  : "Yorug‘ mavzu"}
            </button>
          </>
        }
      />
    </LanguageContext.Provider>
  );
}
const root = document.getElementById("root");
if (!root) throw new Error("Missing Seller root");
createRoot(root).render(<App />);
