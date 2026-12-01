import assert from "node:assert/strict";
import test from "node:test";

import plugin from "../index.js";

const tokenHelper = [
  process.execPath,
  "--eval",
  "process.stdout.write('test-token')",
];

test("OpenCode 1 uses the default provider ID pattern", async () => {
  const hooks = await plugin.server({}, { tokenHelper });
  const unrelated = { headers: {} };
  const alcf = { headers: {} };

  await hooks["chat.headers"](
    { model: { providerID: "another-provider" } },
    unrelated,
  );
  await hooks["chat.headers"](
    { model: { providerID: "alcf-inference-service-small" } },
    alcf,
  );

  assert.equal(unrelated.headers.Authorization, undefined);
  assert.equal(alcf.headers.Authorization, "Bearer test-token");
});

test("OpenCode 1 supports a custom provider ID pattern", async () => {
  const hooks = await plugin.server(
    {},
    { tokenHelper, providerIdPattern: "alcf-(?:s|m)" },
  );
  const output = { headers: {} };
  const excluded = { headers: {} };

  await hooks["chat.headers"]({ model: { providerID: "alcf-s" } }, output);
  await hooks["chat.headers"](
    { model: { providerID: "alcf-small" } },
    excluded,
  );

  assert.equal(output.headers.Authorization, "Bearer test-token");
  assert.equal(excluded.headers.Authorization, undefined);
});

test("OpenCode 2 supports a custom provider ID pattern", async () => {
  let requestHook;
  const ctx = {
    options: { tokenHelper, providerIdPattern: "alcf-m" },
    session: {
      hook: async (name, callback) => {
        assert.equal(name, "http.request");
        requestHook = callback;
      },
    },
  };
  await plugin.setup(ctx);

  const unrelated = { request: { headers: new Headers() } };
  const alcf = { request: { headers: new Headers() } };
  await requestHook({
    model: { providerID: "not-alcf-m" },
    ...unrelated,
  });
  await requestHook({ model: { providerID: "alcf-m" }, ...alcf });

  assert.equal(unrelated.request.headers.get("Authorization"), null);
  assert.equal(alcf.request.headers.get("Authorization"), "Bearer test-token");
});

test("an empty provider ID pattern falls back to the default", async () => {
  const hooks = await plugin.server(
    {},
    { tokenHelper, providerIdPattern: "" },
  );
  const unrelated = { headers: {} };
  const alcf = { headers: {} };

  await hooks["chat.headers"](
    { model: { providerID: "another-provider" } },
    unrelated,
  );
  await hooks["chat.headers"](
    { model: { providerID: "alcf-inference-service-small" } },
    alcf,
  );

  assert.equal(unrelated.headers.Authorization, undefined);
  assert.equal(alcf.headers.Authorization, "Bearer test-token");
});

test("invalid provider ID patterns fail initialization", async () => {
  const options = { tokenHelper, providerIdPattern: "[" };
  const checkError = (error) => {
    assert.equal(error.message, 'Invalid providerIdPattern regex "["');
    assert.ok(error.cause instanceof SyntaxError);
    return true;
  };

  await assert.rejects(() => plugin.server({}, options), checkError);
  await assert.rejects(
    () =>
      plugin.setup({
        options,
        session: {
          hook: async () => assert.fail("hook should not be registered"),
        },
      }),
    checkError,
  );
});

test("token helper failures include troubleshooting guidance", async () => {
  const hooks = await plugin.server(
    {},
    {
      tokenHelper: [
        process.execPath,
        "--eval",
        "process.stderr.write('login required'); process.exit(1)",
      ],
    },
  );
  const output = { headers: {} };

  await assert.rejects(
    () =>
      hooks["chat.headers"](
        { model: { providerID: "alcf-inference-service-small" } },
        output,
      ),
    (error) => {
      assert.match(error.message, /ALCF AI token refresh failed/);
      assert.match(error.message, /Run the configured tokenHelper manually/);
      assert.equal(error.cause.code, 1);
      return true;
    },
  );
  assert.equal(output.headers.Authorization, undefined);
});

test("empty token helper output does not replace authorization", async () => {
  let requestHook;
  await plugin.setup({
    options: {
      tokenHelper: [process.execPath, "--eval", "process.stdout.write(' \\n')"],
    },
    session: {
      hook: async (_name, callback) => {
        requestHook = callback;
      },
    },
  });
  const headers = new Headers({ Authorization: "placeholder" });

  await assert.rejects(
    () =>
      requestHook({
        model: { providerID: "alcf-inference-service-small" },
        request: { headers },
      }),
    (error) => {
      assert.match(error.message, /ALCF AI token refresh failed/);
      assert.equal(error.cause.message, "the helper returned an empty token");
      return true;
    },
  );
  assert.equal(headers.get("Authorization"), "placeholder");
});
