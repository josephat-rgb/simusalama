import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/ota-update.mjs";
import manifest from "../public/ota/manifest.json" with { type: "json" };

function request(method, body = {}) {
  const response = {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.body = value;
      return this;
    }
  };
  handler({ method, body }, response);
  return response;
}

test("OTA endpoint only accepts POST requests", () => {
  const response = request("GET");
  assert.equal(response.statusCode, 405);
  assert.equal(response.headers.allow, "POST");
});

test("OTA endpoint ignores other apps and platforms", () => {
  const wrongApp = request("POST", {
    app_id: "another.app",
    platform: "android",
    version_name: "builtin"
  });
  const wrongPlatform = request("POST", {
    app_id: "tz.simusalama.app",
    platform: "ios",
    version_name: "builtin"
  });
  assert.deepEqual(wrongApp.body, {});
  assert.deepEqual(wrongPlatform.body, {});
});

test("OTA endpoint does not downgrade a newer installed bundle", () => {
  const response = request("POST", {
    app_id: "tz.simusalama.app",
    platform: "android",
    version_name: "99.0.0"
  });
  assert.deepEqual(response.body, {});
});

test("OTA endpoint offers the current verified release to builtin clients", (t) => {
  if (!manifest.url) {
    t.skip("No OTA release has been published yet");
    return;
  }
  const response = request("POST", {
    app_id: "tz.simusalama.app",
    platform: "android",
    version_name: "builtin"
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.version, manifest.version);
  assert.equal(response.body.url, manifest.url);
  assert.match(response.body.checksum, /^[a-f0-9]{64}$/i);
});

test("OTA endpoint does not resend the already installed release", () => {
  if (!manifest.url) return;
  const response = request("POST", {
    app_id: "tz.simusalama.app",
    platform: "android",
    version_name: manifest.version
  });
  assert.deepEqual(response.body, {});
});
