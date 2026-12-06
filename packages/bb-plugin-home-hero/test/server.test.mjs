import assert from "node:assert/strict";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { GREETING_EFFECTS } from "../greeting.ts";
import plugin from "../server.ts";
import { readFileSync } from "node:fs";

const png = `data:image/png;base64,${readFileSync(new URL("./fixtures/icon.png", import.meta.url)).toString("base64")}`;
const svg = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString("base64")}`;

const cases = [];
const test = (name, fn) => cases.push({ name, fn });

test("a fresh install randomizes and animates the greeting and keeps the default split font", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "home-hero" });
  plugin(bb);
  assert.deepEqual(await harness.behavior.callRpc("getAppearance", null), {
    displayName: "",
    iconDataUrl: null,
    randomizeFont: false,
    randomizeGreeting: true,
    animateGreeting: true,
    greetingEffect: "random",
  });
  await harness.lifecycle.dispose();
});

test("an existing install keeps default split font and can toggle each setting independently", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "home-hero", settings: { displayName: "Alex" } });
  plugin(bb);
  const initial = await harness.behavior.callRpc("getAppearance", null);
  assert.equal(initial.displayName, "Alex");
  assert.equal(initial.randomizeFont, false);
  assert.equal(initial.randomizeGreeting, true);
  assert.equal(initial.animateGreeting, true);
  assert.equal(initial.greetingEffect, "random");
  await harness.behavior.setSettings({ randomizeFont: true });
  const withRandomFont = await harness.behavior.callRpc("getAppearance", null);
  assert.equal(withRandomFont.randomizeFont, true);
  assert.equal(withRandomFont.randomizeGreeting, true);
  assert.equal(withRandomFont.animateGreeting, true);
  await harness.behavior.setSettings({ animateGreeting: false });
  const saved = await harness.behavior.callRpc("setIcon", { iconDataUrl: png });
  assert.equal(saved.randomizeFont, true);
  assert.equal(saved.randomizeGreeting, true);
  assert.equal(saved.animateGreeting, false);
  await harness.behavior.setSettings({ randomizeGreeting: false, randomizeFont: false });
  const updated = await harness.behavior.callRpc("getAppearance", null);
  assert.equal(updated.randomizeGreeting, false);
  assert.equal(updated.randomizeFont, false);
  await harness.lifecycle.dispose();
});

test("declares Entrance effect select setting with random and every effect", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "home-hero" });
  plugin(bb);
  const descriptor = harness.registrations.settingsDescriptors.greetingEffect;
  assert.ok(descriptor, "greetingEffect setting should be registered");
  assert.equal(descriptor.type, "select");
  assert.equal(descriptor.label, "Entrance effect");
  assert.equal(descriptor.default, "random");
  assert.match(descriptor.description ?? "", /Animate greeting/i);
  assert.deepEqual(descriptor.options, ["random", ...GREETING_EFFECTS]);
  assert.equal(descriptor.experimental_optionLabels?.random, "Random");
  assert.match(descriptor.experimental_optionLabels?.typewriter ?? "", /typewriter/i);
  for (const option of descriptor.options) {
    assert.ok(descriptor.experimental_optionLabels?.[option], `missing readable label for ${option}`);
  }
  await harness.lifecycle.dispose();
});

test("settings stored by 0.1.4 without greetingEffect load unchanged and default to random", async () => {
  const { bb, harness } = createFakePluginHost({
    pluginId: "home-hero",
    settings: {
      displayName: "Alex",
      randomizeFont: true,
      randomizeGreeting: false,
      animateGreeting: true,
    },
  });
  plugin(bb);
  assert.deepEqual(await harness.behavior.callRpc("getAppearance", null), {
    displayName: "Alex",
    iconDataUrl: null,
    randomizeFont: true,
    randomizeGreeting: false,
    animateGreeting: true,
    greetingEffect: "random",
  });
  await harness.lifecycle.dispose();
});

test("greetingEffect can be pinned and unknown stored values fall back to random", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "home-hero", settings: { greetingEffect: "bogus" } });
  plugin(bb);
  assert.equal((await harness.behavior.callRpc("getAppearance", null)).greetingEffect, "random");

  await harness.behavior.setSettings({ greetingEffect: "typewriter" });
  assert.equal((await harness.behavior.callRpc("getAppearance", null)).greetingEffect, "typewriter");

  await harness.behavior.setSettings({ greetingEffect: "fade" });
  assert.equal((await harness.behavior.callRpc("getAppearance", null)).greetingEffect, "fade");

  await harness.behavior.setSettings({ greetingEffect: "random" });
  assert.equal((await harness.behavior.callRpc("getAppearance", null)).greetingEffect, "random");

  await harness.lifecycle.dispose();
});

test("appearance() falls back to random when settings.get() returns an unknown greetingEffect", async () => {
  let handlers;
  const fakeBb = {
    settings: {
      define: () => ({
        get: async () => ({
          displayName: "Alex",
          randomizeFont: false,
          randomizeGreeting: true,
          animateGreeting: true,
          greetingEffect: "removed-effect",
        }),
      }),
    },
    storage: {
      database: () => ({ prepare: () => ({ get: () => undefined, run: () => {} }) }),
      migrate: () => {},
    },
    rpc: {
      register: (_contract, impl) => {
        handlers = impl;
      },
    },
  };
  plugin(fakeBb);
  assert.equal((await handlers.getAppearance()).greetingEffect, "random");
});

test("the greeting name comes from settings, trimmed", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "home-hero" });
  plugin(bb);
  await harness.behavior.setSettings({ displayName: "  Alex  " });
  assert.equal((await harness.behavior.callRpc("getAppearance", null)).displayName, "Alex");
  await harness.behavior.setSettings({ displayName: "" });
  assert.equal((await harness.behavior.callRpc("getAppearance", null)).displayName, "");
  await harness.lifecycle.dispose();
});

test("a valid icon is stored and read back", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "home-hero" });
  plugin(bb);
  const saved = await harness.behavior.callRpc("setIcon", { iconDataUrl: png });
  assert.equal(saved.iconDataUrl, png);
  assert.equal((await harness.behavior.callRpc("getAppearance", null)).iconDataUrl, png);
  await harness.lifecycle.dispose();
});

test("an invalid upload is rejected and the previous icon survives", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "home-hero" });
  plugin(bb);
  await harness.behavior.callRpc("setIcon", { iconDataUrl: png });
  await assert.rejects(harness.behavior.callRpc("setIcon", { iconDataUrl: svg }), /PNG, JPEG or WebP/);
  await assert.rejects(
    harness.behavior.callRpc("setIcon", { iconDataUrl: "data:image/png;base64,%%%" }),
    /base64/,
  );
  assert.equal((await harness.behavior.callRpc("getAppearance", null)).iconDataUrl, png);
  await harness.lifecycle.dispose();
});

test("a null icon removes it", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "home-hero" });
  plugin(bb);
  await harness.behavior.callRpc("setIcon", { iconDataUrl: png });
  const cleared = await harness.behavior.callRpc("setIcon", { iconDataUrl: null });
  assert.equal(cleared.iconDataUrl, null);
  assert.equal((await harness.behavior.callRpc("getAppearance", null)).iconDataUrl, null);
  await harness.lifecycle.dispose();
});

test("the icon survives a plugin reload", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "home-hero" });
  plugin(bb);
  await harness.behavior.callRpc("setIcon", { iconDataUrl: png });
  const reloaded = await harness.lifecycle.reload(plugin);
  assert.equal((await reloaded.harness.behavior.callRpc("getAppearance", null)).iconDataUrl, png);
  await reloaded.harness.lifecycle.dispose();
});

let failed = 0;
for (const { name, fn } of cases) {
  try {
    await fn();
    console.log(`ok ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`not ok ${name}\n${error.stack}`);
  }
}
process.exitCode = failed ? 1 : 0;
