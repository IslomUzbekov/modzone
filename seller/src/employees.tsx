import { useState } from "react";
import { api } from "./api";
import type { Employee } from "./api";
import { ActionForm, Dialog, List, allowed, display, useText } from "./ui";
import type { Row } from "./ui";
type Staff = {
  id: number;
  username: string;
  roles: string[];
  enabled: boolean;
};
export function Employees({
  employee,
  telegram,
}: {
  employee: Employee;
  telegram: boolean;
}) {
  const t = useText();
  const [selected, setSelected] = useState<Staff>();
  const [revision, refresh] = useState(0);
  const [invite, setInvite] = useState("");
  const [audit, setAudit] = useState(false);
  const roles = ["manager", "inventory", "finance"];
  const label = (role: string) =>
    role === "manager"
      ? t("Управление заказами", "Buyurtmalar boshqaruvi")
      : role === "inventory"
        ? t("Склад", "Ombor")
        : t("Финансы", "Moliya");
  return (
    <>
      <List<Staff>
        endpoint="staff/"
        revision={revision}
        headers={[
          t("Сотрудник", "Xodim"),
          t("Роли", "Rollar"),
          t("Доступ", "Kirish"),
        ]}
        row={(row) => (
          <>
            <td>
              <button
                className="text-action"
                onClick={() => {
                  setSelected(row);
                  setInvite("");
                }}
              >
                {row.username}
              </button>
            </td>
            <td>{row.roles.map(label).join(", ") || "—"}</td>
            <td>
              {row.enabled
                ? t("Активен", "Faol")
                : t("Отозван", "Bekor qilindi")}
            </td>
          </>
        )}
      />
      {selected && (
        <Dialog
          title={selected.username}
          close={() => {
            setSelected(undefined);
            setInvite("");
          }}
        >
          <ActionForm
            initial={Object.fromEntries([
              ["enabled", selected.enabled],
              ...roles.map((role) => [role, selected.roles.includes(role)]),
            ])}
            fields={[
              {
                name: "enabled",
                label: t("Доступ разрешён", "Kirishga ruxsat"),
                kind: "checkbox",
              },
              ...roles.map((role) => ({
                name: role,
                label: label(role),
                kind: "checkbox" as const,
              })),
            ]}
            save={async (data) => {
              const values = data as Row;
              await api.request("staff/" + selected.id + "/roles/", {
                method: "POST",
                idempotent: true,
                data: {
                  roles: roles.filter((role) => values[role]),
                  enabled: values.enabled,
                  expected_roles: selected.roles,
                  expected_enabled: selected.enabled,
                },
              });
              setSelected(undefined);
              refresh((value) => value + 1);
            }}
          />
          {telegram && selected.enabled && (
            <ActionForm
              fields={[]}
              label={t("Пригласить в Telegram", "Telegramga taklif qilish")}
              save={async () => {
                const { data } = await api.request<{ invitation: string }>(
                  "staff/" + selected.id + "/telegram-invitation/",
                  { method: "POST", data: {} },
                );
                setInvite(data.invitation);
              }}
            />
          )}
          {invite && (
            <p className="notice" role="status">
              {invite}
            </p>
          )}
        </Dialog>
      )}
      {allowed(employee, "view_rolechange") && (
        <section>
          <button
            aria-expanded={audit}
            onClick={() => setAudit((value) => !value)}
          >
            {t("История доступа", "Kirish tarixi")}
          </button>
          {audit && (
            <List<Row & { id: number }>
              endpoint="audit/roles/"
              revision={revision}
              headers={[
                t("Дата", "Sana"),
                t("Сотрудник", "Xodim"),
                t("Роли", "Rollar"),
              ]}
              row={(row) => (
                <>
                  <td>{display(row.created_at)}</td>
                  <td>{display(row.employee_id)}</td>
                  <td>{display(row.roles)}</td>
                </>
              )}
            />
          )}
        </section>
      )}
    </>
  );
}
