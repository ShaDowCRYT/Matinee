import { describe, expect, it } from "vitest";

import { createTicketSigner } from "../../lib/tickets.js";
import { encodeTicketCursor } from "./schema.js";
import { createTicketsService } from "./service.js";
import type {
  TicketListInput,
  TicketRecord,
  TicketSeat,
  TicketsRepository,
} from "./types.js";

const secret = "test-ticket-secret-12345678901234567890";
const orderId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const showtimeId = "44444444-4444-4444-8444-444444444444";
const seat: TicketSeat = {
  id: "33333333-3333-4333-8333-333333333333",
  rowLabel: "A",
  seatNumber: 1,
};
const NOW = new Date("2099-01-01T00:00:00.000Z");

function record(overrides: Partial<TicketRecord> = {}): TicketRecord {
  return {
    orderId,
    status: "paid",
    totalCents: 2160,
    currency: "USD",
    createdAt: new Date("2099-01-01T00:00:00.000Z"),
    seats: [seat],
    showtime: {
      id: showtimeId,
      startsAt: new Date("2099-01-02T10:00:00.000Z"),
      status: "scheduled",
      movieTitle: "Test Film",
      posterUrl: null,
      cinemaName: "Test Cinema",
      cinemaArea: "Lagos",
      screenName: "Screen 1",
    },
    ...overrides,
  };
}

function repository(
  records: readonly TicketRecord[] = [record()],
  calls: TicketListInput[] = [],
): TicketsRepository {
  return {
    async listForUser(input) {
      calls.push(input);
      const filtered = records.filter((item) =>
        input.when === "upcoming"
          ? item.showtime.startsAt >= input.now
          : item.showtime.startsAt < input.now,
      );
      const cursor = input.cursor;
      return filtered
        .filter((item) =>
          cursor === undefined
            ? true
            : item.createdAt < cursor.createdAt ||
              (item.createdAt.getTime() === cursor.createdAt.getTime() && item.orderId < cursor.id),
        )
        .sort((a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() || b.orderId.localeCompare(a.orderId),
        )
        .slice(0, input.limit + 1);
    },
    async findById(id) {
      return records.find((item) => item.orderId === id);
    },
  };
}

function service(records: readonly TicketRecord[] = [record()], calls: TicketListInput[] = []) {
  return createTicketsService({
    repository: repository(records, calls),
    signer: createTicketSigner({ secret }),
    now: () => NOW,
  });
}

describe("tickets service", () => {
  it("lists tickets with flat prompt fields and a signed token", async () => {
    const { tickets, nextCursor } = await service().listForUser({ userId, when: "upcoming" });

    expect(tickets).toHaveLength(1);
    expect(tickets[0]).toMatchObject({
      orderId,
      status: "paid",
      film: "Test Film",
      posterUrl: null,
      cinema: "Test Cinema",
      screen: "Screen 1",
      startsAt: "2099-01-02T10:00:00.000Z",
      seats: [seat],
    });
    expect(nextCursor).toBeNull();
    await expect(
      createTicketSigner({ secret }).verify(tickets[0]?.ticketToken ?? ""),
    ).resolves.toMatchObject({
      status: "valid",
      claims: { orderId, showtimeId, seatCount: 1 },
    });
  });

  it("includes a ticket token only for paid tickets", async () => {
    const refundPendingId = "55555555-5555-4555-8555-555555555555";
    const refundedId = "66666666-6666-4666-8666-666666666666";
    const records = [
      record(),
      record({ orderId: refundPendingId, status: "refund_pending" }),
      record({ orderId: refundedId, status: "refunded" }),
    ];

    const { tickets } = await service(records).listForUser({ userId, when: "upcoming" });

    expect(tickets.map((ticket) => ticket.status)).toEqual([
      "refunded",
      "refund_pending",
      "paid",
    ]);
    expect(tickets[0]).not.toHaveProperty("ticketToken");
    expect(tickets[1]).not.toHaveProperty("ticketToken");
    expect(typeof tickets[2]?.ticketToken).toBe("string");
  });

  it("filters upcoming and past and uses cursor pagination", async () => {
    const records = Array.from({ length: 21 }, (_, index) =>
      record({
        orderId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        createdAt: new Date(NOW.getTime() - index * 1000),
      }),
    );
    records.push(
      record({
        orderId: "99999999-9999-4999-8999-999999999999",
        createdAt: new Date(NOW.getTime() - 99_000),
        showtime: { ...record().showtime, startsAt: new Date("2000-01-02T10:00:00.000Z") },
      }),
    );
    const calls: TicketListInput[] = [];
    const first = await service(records, calls).listForUser({ userId, when: "upcoming" });

    expect(first.tickets).toHaveLength(20);
      expect(
        first.tickets.some((item) => item.orderId === "99999999-9999-4999-8999-999999999999"),
      ).toBe(false);
    expect(first.nextCursor).not.toBeNull();

    const second = await service(records, calls).listForUser({
      userId,
      when: "upcoming",
      cursor: first.nextCursor ?? "",
    });
    expect(second.tickets).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    expect(calls[0]).toMatchObject({ userId, when: "upcoming", limit: 20 });
    expect(calls[1]?.cursor).toBeDefined();

    const past = await service(records).listForUser({ userId, when: "past" });
    expect(past.tickets.map((item) => item.orderId)).toEqual([
      "99999999-9999-4999-8999-999999999999",
    ]);
  });

  it("rejects a malformed cursor", async () => {
    await expect(
      service().listForUser({ userId, when: "upcoming", cursor: "bad-cursor" }),
    ).rejects.toMatchObject({ status: 400, code: "INVALID_CURSOR" });
  });

  it("uses a cursor made by the schema helper", async () => {
    const cursor = encodeTicketCursor({ createdAt: NOW, id: orderId });
    const calls: TicketListInput[] = [];
    await service([], calls).listForUser({ userId, when: "upcoming", cursor });
    expect(calls[0]?.cursor).toEqual({ createdAt: NOW, id: orderId });
  });

  it("verifies a valid ticket and returns the prompt shape", async () => {
    const token = await createTicketSigner({ secret }).sign({
      orderId,
      showtimeId,
      seatCount: 1,
      expiresAt: new Date("2099-01-03T10:00:00.000Z"),
    });

    const result = await service().verifyTicket({ token, requestId: "request-1" });

    expect(result).toEqual({
      valid: true,
      reason: null,
      film: "Test Film",
      startsAt: "2099-01-02T10:00:00.000Z",
      cinema: "Test Cinema",
      screen: "Screen 1",
      seats: [seat],
    });
  });

  it("reports a tampered token as invalid", async () => {
    const token = await createTicketSigner({ secret }).sign({
      orderId,
      showtimeId,
      seatCount: 1,
      expiresAt: new Date("2099-01-03T10:00:00.000Z"),
    });
    const parts = token.split(".");
    const signature = parts[2] ?? "";
    parts[2] = `${signature.startsWith("A") ? "B" : "A"}${signature.slice(1)}`;

    await expect(service().verifyTicket({ token: parts.join(".") })).resolves.toMatchObject({
      valid: false,
      reason: "INVALID_TOKEN",
      seats: [],
    });
  });

  it("reports an expired token separately", async () => {
    const token = await createTicketSigner({ secret }).sign({
      orderId,
      showtimeId,
      seatCount: 1,
      expiresAt: new Date("2000-01-03T10:00:00.000Z"),
    });

    await expect(service().verifyTicket({ token })).resolves.toMatchObject({
      valid: false,
      reason: "EXPIRED_TOKEN",
    });
  });

  it("rejects a refunded ticket", async () => {
    const token = await createTicketSigner({ secret }).sign({
      orderId,
      showtimeId,
      seatCount: 1,
      expiresAt: new Date("2099-01-03T10:00:00.000Z"),
    });

    await expect(
      service([record({ status: "refunded" })]).verifyTicket({ token }),
    ).resolves.toMatchObject({ valid: false, reason: "ORDER_NOT_PAID" });
  });

  it("rejects a paid ticket for a cancelled showtime", async () => {
    const token = await createTicketSigner({ secret }).sign({
      orderId,
      showtimeId,
      seatCount: 1,
      expiresAt: new Date("2099-01-03T10:00:00.000Z"),
    });

    await expect(
      service([
        record({
          showtime: {
            ...record().showtime,
            status: "cancelled",
          },
        }),
      ]).verifyTicket({ token }),
    ).resolves.toMatchObject({ valid: false, reason: "SHOWTIME_CANCELLED" });
  });

  it("rejects a signed token with no order", async () => {
    const token = await createTicketSigner({ secret }).sign({
      orderId,
      showtimeId,
      seatCount: 1,
      expiresAt: new Date("2099-01-03T10:00:00.000Z"),
    });

    await expect(service([]).verifyTicket({ token })).resolves.toMatchObject({
      valid: false,
      reason: "ORDER_NOT_FOUND",
    });
  });
});
