import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { GREETING_EFFECT_OPTIONS } from "./greeting.ts";

export const MAX_ICON_DATA_URL = 400_000;

export const appearanceSchema = z
  .object({
    displayName: z.string().max(80),
    iconDataUrl: z.string().max(MAX_ICON_DATA_URL).nullable(),
    randomizeFont: z.boolean(),
    randomizeGreeting: z.boolean(),
    animateGreeting: z.boolean(),
    greetingEffect: z.enum(GREETING_EFFECT_OPTIONS),
  })
  .strict();

export const rpcContract = defineRpcContract({
  getAppearance: { input: z.null(), output: appearanceSchema },
  setIcon: {
    input: z.object({ iconDataUrl: z.string().max(MAX_ICON_DATA_URL).nullable() }).strict(),
    output: appearanceSchema,
  },
});

export type Appearance = z.infer<typeof appearanceSchema>;
