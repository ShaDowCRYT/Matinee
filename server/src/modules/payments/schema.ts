import { z } from "zod";

export const webhookHeadersSchema = z.object({
  "verif-hash": z.string().min(1),
});

export const webhookPayloadSchema = z.record(z.string(), z.unknown());
