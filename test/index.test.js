import assert from "node:assert/strict";
import test from "node:test";

import plugin from "../index.js";

const tokenHelper = [
  process.execPath,
  "--eval",
  "process.stdout.write('test-token')",
];

test("OpenCode 1 uses the default provider prefix", async () => {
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

test("OpenCode 1 supports a custom provider regex", async () => {
  const hooks = await plugin.server(
    {},
    { tokenHelper, providerPrefix: "alcf-(?:s|m)$" },
  );
  const output = { headers: {} };
  const excluded = { headers: {} };

  await hooks["chat.headers"]({ model: { providerID: "alcf-s" } }, output);
  await hooks["chat.headers"](
    { model: { providerID: "alcf-large" } },
    excluded,
  );

  assert.equal(output.headers.Authorization, "Bearer test-token");
  assert.equal(excluded.headers.Authorization, undefined);
});

test("OpenCode 2 supports a custom provider regex", async () => {
  let requestHook;
  const ctx = {
    options: { tokenHelper, providerPrefix: "alcf-" },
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

test("an empty provider prefix falls back to the default", async () => {
  const hooks = await plugin.server(
    {},
    { tokenHelper, providerPrefix: "" },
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

test("invalid provider regexes fail initialization", async () => {
  const options = { tokenHelper, providerPrefix: "[" };
  const checkError = (error) => {
    assert.equal(error.message, 'Invalid providerPrefix regex "["');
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
