import { z } from "zod";

export const showtimeIdParamSchema = z.uuid("Invalid id");
export const seatIdParamSchema = z.uuid("Invalid id");

export const holdBodySchema = z.object({
  seatId: z.uuid("Invalid id"),
});
