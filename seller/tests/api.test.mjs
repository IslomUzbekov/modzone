import test from "node:test";
import assert from "node:assert/strict";
import { ApiError, SellerApi, query } from "../src/api.ts";

test("csrf is refreshed at login; transport is same-origin and requests cannot redirect", async () => {
  const seen = [];
  const api = new SellerApi(async (path, options) => {
    seen.push([path, options]);
    return Response.json({
      employee: null,
      csrf_token: seen.length === 1 ? "first" : "second",
    });
  });
  await api.session();
  await api.authenticate("login/", { username: "fixture", password: "dummy" });
  await api.request("products/1/", {
    method: "PATCH",
    data: { is_published: false },
    etag: '"v1"',
  });
  assert.equal(seen[1][1].headers.get("X-CSRFToken"), "first");
  assert.equal(seen[2][1].headers.get("X-CSRFToken"), "second");
  assert.equal(seen[2][1].headers.get("If-Match"), '"v1"');
  assert.equal(seen[2][1].credentials, "same-origin");
  assert.equal(seen[2][1].redirect, "error");
  await assert.rejects(api.request("https://third-party.invalid/"), {
    code: "invalid_path",
  });
});

test("uncertain financial retry keeps the original idempotency key", async () => {
  const sent = [];
  let key = 0;
  const api = new SellerApi(
    async (_, options) => {
      sent.push(options.headers.get("Idempotency-Key"));
      if (sent.length === 1) throw new Error("connection lost");
      return Response.json({ status: "confirmed" });
    },
    () => String(++key),
  );
  const command = {
    method: "POST",
    idempotent: true,
    data: { operation: "confirmed" },
  };
  await assert.rejects(api.request("orders/1/transition/", command), {
    code: "network_uncertain",
  });
  await api.request("orders/1/transition/", command);
  assert.deepEqual(sent, ["1", "1"]);
});

test("stale state is reported and expiration clears the session", async () => {
  const api = new SellerApi(async (path) =>
    Response.json(
      { code: "failure" },
      {
        status: path.endsWith("orders/") ? 401 : 412,
      },
    ),
  );
  let expired = false;
  api.onExpired = () => {
    expired = true;
  };
  await assert.rejects(
    api.request("products/1/"),
    (error) => error instanceof ApiError && error.status === 412,
  );
  await assert.rejects(api.request("orders/"), { status: 401 });
  assert.equal(expired, true);
  assert.equal(
    query("orders/", { search: "ABC / 123", status: "", page: 2 }),
    "orders/?search=ABC+%2F+123&page=2",
  );
});
