import { z } from "zod";

export const pageSchema = z.coerce.number().int().min(1).max(20).default(1);
export const movieIdSchema = z.coerce.number().int().positive();
export const searchQuerySchema = z.string().trim().min(1).max(100);

export const pageQuerySchema = z.object({ page: pageSchema.optional() });
export const searchQueryInputSchema = z.object({
  q: searchQuerySchema,
  page: pageSchema.optional(),
});
