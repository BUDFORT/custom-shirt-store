import assert from "node:assert/strict";
import test from "node:test";

const { validateCustomizerE2eConfig } = await import("../scripts/run-customizer-e2e.mjs");
const url = (database: string) => `postgresql://e2e:secret@localhost:5432/${database}`;
const valid = { RUN_CUSTOMIZED_PURCHASE_E2E: "1", E2E_DATABASE_URL: url("customshirtstore_customizer_e2e_test") };

test("customizer E2E launcher accepts only the dedicated isolated target", () => {
  const result = validateCustomizerE2eConfig({ e2e: valid, development: { DATABASE_URL: url("customshirtstore_dev_replacement") } });
  assert.equal(result.e2eDatabase, "customshirtstore_customizer_e2e_test");
});

for (const [name, e2e, development] of [
  ["missing run flag", { ...valid, RUN_CUSTOMIZED_PURCHASE_E2E: undefined }, {}],
  ["wrong run flag", { ...valid, RUN_CUSTOMIZED_PURCHASE_E2E: "0" }, {}],
  ["missing E2E URL", { RUN_CUSTOMIZED_PURCHASE_E2E: "1" }, {}],
  ["non-test database", { ...valid, E2E_DATABASE_URL: url("customshirtstore_customizer_e2e") }, {}],
  ["wrong test database", { ...valid, E2E_DATABASE_URL: url("other_test") }, {}],
  ["development database", { ...valid, E2E_DATABASE_URL: url("customshirtstore_dev_replacement") }, {}],
  ["matching development URL", valid, { DATABASE_URL: valid.E2E_DATABASE_URL }],
] as const) test(`customizer E2E launcher rejects ${name}`, () => assert.throws(() => validateCustomizerE2eConfig({ e2e, development })));
