import { z } from "zod";

export const idempotencyKeyHeaderSchema = z
  .string()
  .min(8)
  .max(100)
  .regex(/^[\x20-\x7E]+$/, "Invalid idempotency key");

export const orderIdParamSchema = z.uuid("Invalid id");

export const checkoutBodySchema = z
  .object({
    showtimeId: z.uuid("Invalid id"),
    seatIds: z
      .array(z.uuid("Invalid id"))
      .min(1, "At least one seat is required")
      .max(8, "At most 8 seats may be booked")
      .refine((seatIds) => new Set(seatIds).size === seatIds.length, {
        message: "Duplicate seats are not allowed",
      }),
  })
  .strict();
