import assert from "node:assert/strict";
import test from "node:test";

import extension from "../src/extension.js";
import { createFakeDom } from "./helpers/fake-dom.js";

const dom = createFakeDom();
const saved = {};
const fakeGlobals = {
  document: dom.doc,
  MutationObserver: dom.MutationObserver,
  roamAlphaAPI: {
    data: { q: () => [], pull: () => null, block: { addComment: async () => null } },
    util: { pageTitleToDate: () => null },
    ui: {
      blockContextMenu: {
        addCommand: async ({ label }) => { globalThis.__menuCalls.push(["add", label]); },
        removeCommand: ({ label }) => { globalThis.__menuCalls.push(["remove", label]); },
      },
    },
  },
};
test.before(() => {
  globalThis.__menuCalls = [];
  for (const key of Object.keys(fakeGlobals)) {
    saved[key] = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value: fakeGlobals[key], configurable: true, writable: true });
  }
});
test.after(() => {
  delete globalThis.__menuCalls;
  for (const key of Object.keys(fakeGlobals)) {
    if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
    else delete globalThis[key];
  }
});

function fakeExtensionApi() {
  const values = new Map();
  const calls = [];
  return {
    calls,
    settings: {
      canSet: true,
      get: (key) => values.get(key) ?? null,
      set: async (key, value) => { values.set(key, value); calls.push(["setting:set", key, value]); return null; },
      panel: {
        create: async (config) => { calls.push(["panel:create", config.tabTitle]); return null; },
      },
    },
    ui: {
      commandPalette: {
        addCommand: async ({ label }) => { calls.push(["command:add", label]); return null; },
        removeCommand: async ({ label }) => { calls.push(["command:remove", label]); return null; },
      },
    },
  };
}

test("extension exports the Roam lifecycle contract and survives repeated unload", async () => {
  assert.equal(typeof extension.onload, "function");
  assert.equal(typeof extension.onunload, "function");

  const api = fakeExtensionApi();
  const cleanup = await extension.onload({ extensionAPI: api, extension: { version: "test" } });
  assert.equal(typeof cleanup, "function");
  assert.equal(typeof globalThis.__ROAM_ATTR_CHARTS_VERSION, "string");
  await cleanup();
  await extension.onunload();
  await extension.onunload();

  assert.equal(api.calls.filter(([name]) => name === "command:add").length, 1);
  assert.equal(api.calls.filter(([name]) => name === "command:remove").length, 1);
  assert.deepEqual(api.calls.slice(0, 4), [
    ["setting:set", "default-range", "30d"],
    ["setting:set", "default-kind", "spark"],
    ["panel:create", "Attribute Charts"],
    ["command:add", "Attribute Charts: Refresh all charts"],
  ]);
  assert.equal(globalThis.__ROAM_ATTR_CHARTS_VERSION, undefined);
  assert.deepEqual(globalThis.__menuCalls, [
    ["add", "Attribute Charts: Insert chart"],
    ["remove", "Attribute Charts: Insert chart"],
  ]);
});

test("a second load disposes the previous runtime before registering again", async () => {
  const firstApi = fakeExtensionApi();
  const secondApi = fakeExtensionApi();

  await extension.onload({ extensionAPI: firstApi, extension: { version: "one" } });
  const cleanup = await extension.onload({ extensionAPI: secondApi, extension: { version: "two" } });

  assert.equal(firstApi.calls.filter(([name]) => name === "command:remove").length, 1);
  assert.equal(secondApi.calls.filter(([name]) => name === "command:add").length, 1);
  await cleanup();
});

