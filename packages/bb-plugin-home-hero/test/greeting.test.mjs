import assert from "node:assert/strict";
import {
  chooseGreeting,
  DEFAULT_GREETING_FONT,
  formatGreeting,
  GREETING_EFFECTS,
  greetingFor,
  normalizeGreetingEffect,
} from "../greeting.ts";

const cases = [];
const test = (name, fn) => cases.push({ name, fn });

test("greeting boundaries", () => {
  assert.equal(greetingFor(0), "Morning");
  assert.equal(greetingFor(11), "Morning");
  assert.equal(greetingFor(12), "Afternoon");
  assert.equal(greetingFor(16), "Afternoon");
  assert.equal(greetingFor(17), "Evening");
  assert.equal(greetingFor(23), "Evening");
  assert.equal(greetingFor(Number.NaN), "Morning");
});

test("no name means no stray comma", () => {
  assert.equal(formatGreeting(11, ""), "Morning");
  assert.equal(formatGreeting(16, "   "), "Afternoon");
});

test("named greeting joins with a comma and space", () => {
  assert.equal(formatGreeting(11, "Alex"), "Morning, Alex");
  assert.equal(formatGreeting(12, " Alex "), "Afternoon, Alex");
  assert.equal(formatGreeting(17, "Alex"), "Evening, Alex");
});

test("random greetings, fonts, and effects exclude the previous picks", () => {
  const random = Math.random;
  Math.random = () => 0;
  try {
    const first = chooseGreeting(11);
    assert.deepEqual(first, { label: "Hello", fontFamily: DEFAULT_GREETING_FONT, effect: "typewriter" });
    const second = chooseGreeting(11, first);
    assert.equal(second.label, "Hi");
    assert.notEqual(second.fontFamily, first.fontFamily);
    assert.notEqual(second.effect, first.effect);
    assert.equal(formatGreeting(11, " Alex ", second.label), "Hi, Alex");
    assert.equal(formatGreeting(11, " ", second.label), "Hi");
  } finally {
    Math.random = random;
  }
});

test("normalizeGreetingEffect keeps valid effects and falls back to random", () => {
  assert.equal(normalizeGreetingEffect("random"), "random");
  for (const effect of GREETING_EFFECTS) {
    assert.equal(normalizeGreetingEffect(effect), effect);
  }
  for (const invalid of ["", "bogus", "TYPEWRITER", null, undefined, 42, {}]) {
    assert.equal(normalizeGreetingEffect(invalid), "random");
  }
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
