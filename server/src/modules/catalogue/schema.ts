import { z } from "zod";

import { isRealDateString } from "./dates.js";

export const tmdbIdParamSchema = z.coerce.number().int().positive();
export const uuidParamSchema = z.uuid("Invalid id");

export const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a YYYY-MM-DD date")
  .refine(isRealDateString, "Invalid calendar date");

export const daysSchema = z.coerce.number().int().min(1).max(7);

export const movieShowtimesQuerySchema = z.object({
  from: dateStringSchema.optional(),
  days: daysSchema.optional(),
});

export const cinemaShowtimesQuerySchema = z.object({
  date: dateStringSchema.optional(),
});
