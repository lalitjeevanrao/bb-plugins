import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { MAX_DISPLAY_NAME, validateIconDataUrl } from "./appearance.ts";
import { appearanceSchema, rpcContract } from "./contract.ts";
import {
  GREETING_EFFECT_OPTIONS,
  normalizeGreetingEffect,
  type GreetingEffectOption,
} from "./greeting.ts";

const ICON_ID = "icon";

const GREETING_EFFECT_LABELS: Record<GreetingEffectOption, string> = {
  random: "Random",
  typewriter: "Typewriter (left to right)",
  fade: "Fade",
  rise: "Rise",
  slide: "Slide",
  pop: "Pop",
  settle: "Settle",
  focus: "Focus",
  wipe: "Wipe",
  unfold: "Unfold",
  flip: "Flip",
  swing: "Swing",
};

export default function plugin(bb: BbPluginApi) {
  const settings = bb.settings.define({
    displayName: {
      type: "string",
      label: "Greeting name",
      description: "Shown after the greeting. Leave blank for a greeting without a name.",
      default: "",
      experimental_schema: z.string().max(MAX_DISPLAY_NAME),
    },
    randomizeFont: {
      type: "boolean",
      label: "Randomize font",
      description: "Pick a font for the whole greeting each time you open Home. Off keeps the default Palatino italic and Georgia small-caps look.",
      default: false,
    },
    randomizeGreeting: {
      type: "boolean",
      label: "Randomize greeting",
      description: "Pick a greeting each time you open Home. Turn off to use the time of day.",
      default: true,
    },
    animateGreeting: {
      type: "boolean",
      label: "Animate greeting",
      description: "When off, the full greeting appears immediately.",
      default: true,
    },
    greetingEffect: {
      type: "select",
      label: "Entrance effect",
      description: "Only applies when Animate greeting is on. Random picks a different effect each time you open Home.",
      options: [...GREETING_EFFECT_OPTIONS],
      experimental_optionLabels: GREETING_EFFECT_LABELS,
      default: "random",
    },
  });

  const db = bb.storage.database();
  bb.storage.migrate(db, [
    "CREATE TABLE IF NOT EXISTS appearance (id TEXT PRIMARY KEY, mime TEXT NOT NULL, bytes BLOB NOT NULL)",
  ]);

  const readIcon = () => {
    const row = db.prepare("SELECT mime, bytes FROM appearance WHERE id = ?").get(ICON_ID) as
      | { mime: string; bytes: Uint8Array }
      | undefined;
    return row ? `data:${row.mime};base64,${Buffer.from(row.bytes).toString("base64")}` : null;
  };

  const appearance = async () => {
    const { displayName, randomizeFont, randomizeGreeting, animateGreeting, greetingEffect } = await settings.get();
    return appearanceSchema.parse({
      displayName: typeof displayName === "string" ? displayName.trim().slice(0, MAX_DISPLAY_NAME) : "",
      iconDataUrl: readIcon(),
      randomizeFont: randomizeFont === true,
      randomizeGreeting: randomizeGreeting !== false,
      animateGreeting: animateGreeting !== false,
      greetingEffect: normalizeGreetingEffect(greetingEffect),
    });
  };

  bb.rpc.register(rpcContract, {
    getAppearance: appearance,
    setIcon: async ({ iconDataUrl }) => {
      // Throws on invalid uploads; the stored icon is left untouched.
      const valid = validateIconDataUrl(iconDataUrl);
      if (valid === null) {
        db.prepare("DELETE FROM appearance WHERE id = ?").run(ICON_ID);
      } else {
        const mime = valid.slice("data:".length, valid.indexOf(";base64"));
        const payload = valid.slice(valid.indexOf(";base64") + ";base64".length + 1);
        db.prepare(
          "INSERT INTO appearance (id, mime, bytes) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET mime = excluded.mime, bytes = excluded.bytes",
        ).run(ICON_ID, mime, Buffer.from(payload, "base64"));
      }
      return appearance();
    },
  });
}
