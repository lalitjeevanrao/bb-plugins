import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

export const effectSchema = z.enum(["auto", "snow", "rain", "blossoms", "fireflies", "aurora", "stars", "leaves", "embers"]);
export const intensitySchema = z.enum(["light", "normal", "heavy"]);
export const threadIdSchema = z.string().regex(/^thr_[a-z0-9]{4,40}$/i);

export const settingsSchema = z.object({
  enabled: z.boolean(),
  effect: effectSchema,
  intensity: intensitySchema,
  glow: z.boolean(),
}).strict();

export const stateSchema = z.object({
  settings: settingsSchema,
  hiddenThreads: z.array(threadIdSchema),
}).strict();

const threadInput = z.object({ threadId: threadIdSchema }).strict();

export const rpcContract = defineRpcContract({
  getState: { input: z.null(), output: stateSchema },
  hideInThread: { input: threadInput, output: stateSchema },
  showInThread: { input: threadInput, output: stateSchema },
});
