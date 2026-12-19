import { z } from "zod";

export const ticketVerifyBodySchema = z
  .object({
    token: z.string().min(10, "Invalid ticket").max(4096, "Invalid ticket"),
  })
  .strict();

export const ticketListQuerySchema = z
  .object({
    when: z.enum(["upcoming", "past"]),
    cursor: z.string().min(1).max(500).optional(),
  })
  .strict();

const ticketCursorSchema = z.object({
  t: z.string().datetime(),
  i: z.uuid(),
});

export function encodeTicketCursor(cursor: { createdAt: Date; id: string }): string {
  return Buffer.from(
    JSON.stringify({ t: cursor.createdAt.toISOString(), i: cursor.id }),
    "utf8",
  ).toString("base64url");
}

export function decodeTicketCursor(value: string): { createdAt: Date; id: string } | undefined {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    const result = ticketCursorSchema.safeParse(parsed);
    if (!result.success) {
      return undefined;
    }
    return { createdAt: new Date(result.data.t), id: result.data.i };
  } catch {
    return undefined;
  }
}
