import assert from "node:assert/strict";
import test from "node:test";
import { assertDesignRequest } from "../lib/designs/request.ts";

function request(origin: string, url = "http://localhost:3100/api/design-assets/initiate") {
  return new Request(url, { headers: { origin } });
}

test("allows same-port loopback aliases outside production", () => {
  assert.doesNotThrow(() => assertDesignRequest(request("http://127.0.0.1:3100"), "development"));
  assert.doesNotThrow(() => assertDesignRequest(request("http://localhost:3100"), "development"));
});

test("keeps origin matching strict for production and non-loopback origins", () => {
  assert.throws(() => assertDesignRequest(request("http://127.0.0.1:3100"), "production"));
  assert.throws(() => assertDesignRequest(request("http://127.0.0.1:3101"), "development"));
  assert.throws(() => assertDesignRequest(request("https://example.test"), "development"));
});
