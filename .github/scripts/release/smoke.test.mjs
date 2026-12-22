import assert from "node:assert/strict";
import test from "node:test";

import { SmokeError, checkBase } from "./smoke.mjs";

function response(status, contentType, body) {
  return {
    status,
    headers: new Map([["content-type", contentType]]),
    text: async () => body,
  };
}

const page = "<!doctype html><title>Skill Trail</title><div id=\"root\"></div>";

test("accepts an HTTPS page shell and healthy database without following redirects", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), redirect: options.redirect });
    if (url.pathname === "/api/health") {
      return response(200, "application/json", '{"ok":true,"db":"up"}');
    }
    return response(200, "text/html; charset=utf-8", page);
  };
  await checkBase("https://skilltrail.example.test/", fetchImpl);
  assert.deepEqual(calls, [
    { url: "https://skilltrail.example.test/", redirect: "error" },
    { url: "https://skilltrail.example.test/api/health", redirect: "error" },
  ]);
});

test("refuses non-HTTPS, credentialed and path-bearing smoke targets", async () => {
  const fetchImpl = async () => {
    throw new Error("must not fetch");
  };
  for (const target of [
    "http://skilltrail.example.test/",
    "https://user:password@skilltrail.example.test/",
    "https://skilltrail.example.test/some/path",
    "https://skilltrail.example.test/?next=elsewhere",
  ]) {
    await assert.rejects(checkBase(target, fetchImpl), SmokeError);
  }
});

test("refuses a bad page, failed health response or down database", async () => {
  const healthy = () => response(200, "application/json", '{"ok":true,"db":"up"}');
  const pageWith = (body) => response(200, "text/html", body);
  for (const [root, health] of [
    [pageWith("not the app"), healthy()],
    [pageWith(page), response(503, "application/json", '{"ok":false,"db":"down"}')],
    [pageWith(page), response(200, "text/plain", "not json")],
    [pageWith(page), response(200, "application/json", "not json")],
    [pageWith(page), response(200, "application/json", '{"ok":true,"db":"down"}')],
  ]) {
    let count = 0;
    await assert.rejects(
      checkBase("https://skilltrail.example.test/", async () => {
        count += 1;
        return count === 1 ? root : health;
      }),
      SmokeError,
    );
  }
});
