import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { rpcContract, settingsSchema, stateSchema } from "./contract";
import { DEFAULTS, EFFECT_CHOICES, INTENSITIES, createSerial, updateHidden } from "./policy.mjs";

const HIDDEN_KEY = "hidden-threads";

const EFFECT_LABELS = {
  auto: "Auto (follows the season and the hour)",
  snow: "Snow",
  rain: "Rain on glass",
  blossoms: "Cherry blossoms",
  fireflies: "Fireflies",
  aurora: "Aurora",
  stars: "Starfield",
  leaves: "Autumn leaves",
  embers: "Embers",
};

export default function plugin(bb: BbPluginApi) {
  const settings = bb.settings.define({
    enabled: {
      type: "boolean",
      label: "Show weather",
      description: "Turn off to stop the effect in every thread. To hide it in one thread, hover its composer and click Hide.",
      default: DEFAULTS.enabled,
    },
    effect: {
      type: "select",
      label: "Effect",
      description: "Auto picks from the month, the hour and your time zone. Nothing leaves your machine.",
      options: [...EFFECT_CHOICES],
      experimental_optionLabels: EFFECT_LABELS,
      default: DEFAULTS.effect,
    },
    intensity: {
      type: "select",
      label: "Intensity",
      description: "How much falls, floats or glows.",
      options: [...INTENSITIES],
      experimental_optionLabels: { light: "Light", normal: "Normal", heavy: "Heavy" },
      default: DEFAULTS.intensity,
    },
    glow: { type: "boolean", label: "Corner glow", description: "Tint the composer's corners to match the effect (frost for snow).", default: DEFAULTS.glow },
  });

  const hidden = async (): Promise<string[]> => updateHidden(await bb.storage.kv.get<unknown>(HIDDEN_KEY), "", false);
  const state = async () => stateSchema.parse({ settings: settingsSchema.parse(await settings.get()), hiddenThreads: await hidden() });
  // One read-change-write at a time, so two viewers saving at once cannot drop each other's choice.
  const serial = createSerial();
  const setHidden = (threadId: string, on: boolean) => serial(async () => {
    await bb.storage.kv.set(HIDDEN_KEY, updateHidden(await hidden(), threadId, on));
    return state();
  });

  bb.rpc.register(rpcContract, {
    getState: state,
    hideInThread: async ({ threadId }) => setHidden(threadId, true),
    showInThread: async ({ threadId }) => setHidden(threadId, false),
  });
}
