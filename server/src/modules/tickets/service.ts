import { addDaysToDate } from "../catalogue/dates.js";
import { HttpError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import type { TicketSigner } from "../../lib/tickets.js";
import {
  decodeTicketCursor,
  encodeTicketCursor,
} from "./schema.js";
import type {
  TicketList,
  TicketRecord,
  TicketResponse,
  TicketVerificationResponse,
  TicketsRepository,
} from "./types.js";

export interface TicketsServiceOptions {
  repository: TicketsRepository;
  signer: TicketSigner;
  now?: () => Date;
}

const PAGE_SIZE = 20;
const TICKET_EXPIRY_DAYS = 1;

function toTicketResponse(record: TicketRecord, ticketToken?: string): TicketResponse {
  return {
    orderId: record.orderId,
    status: record.status,
    film: record.showtime.movieTitle,
    posterUrl: record.showtime.posterUrl,
    cinema: record.showtime.cinemaName,
    screen: record.showtime.screenName,
    startsAt: record.showtime.startsAt.toISOString(),
    seats: record.seats,
    ...(ticketToken === undefined ? {} : { ticketToken }),
  };
}

function invalidVerification(reason: TicketVerificationResponse["reason"]): TicketVerificationResponse {
  return {
    valid: false,
    reason,
    film: null,
    startsAt: null,
    cinema: null,
    screen: null,
    seats: [],
  };
}

export function createTicketsService(options: TicketsServiceOptions) {
  const { repository, signer } = options;
  const now = options.now ?? (() => new Date());

  return {
    async listForUser(input: {
      userId: string;
      when: "upcoming" | "past";
      cursor?: string;
    }): Promise<TicketList> {
      const cursor =
        input.cursor === undefined
          ? undefined
          : decodeTicketCursor(input.cursor);
      if (input.cursor !== undefined && cursor === undefined) {
        throw new HttpError(400, "Invalid cursor", "INVALID_CURSOR");
      }

      const records = await repository.listForUser({
        userId: input.userId,
        when: input.when,
        ...(cursor === undefined ? {} : { cursor }),
        limit: PAGE_SIZE,
        now: now(),
      });
      const pageRecords = records.slice(0, PAGE_SIZE);
      const tickets = await Promise.all(
        pageRecords.map(async (record) => {
          const ticketToken =
            record.status === "paid"
              ? await signer.sign({
                  orderId: record.orderId,
                  showtimeId: record.showtime.id,
                  seatCount: record.seats.length,
                  expiresAt: addDaysToDate(record.showtime.startsAt, TICKET_EXPIRY_DAYS),
                })
              : undefined;
          return toTicketResponse(record, ticketToken);
        }),
      );
      const hasMore = records.length > PAGE_SIZE;
      const lastReturned = pageRecords[pageRecords.length - 1];
      if (!hasMore || lastReturned === undefined) {
        return { tickets, nextCursor: null };
      }
      return {
        tickets,
        nextCursor: encodeTicketCursor({
          createdAt: lastReturned.createdAt,
          id: lastReturned.orderId,
        }),
      };
    },

    async verifyTicket(input: {
      token: string;
      requestId?: string;
    }): Promise<TicketVerificationResponse> {
      const verified = await signer.verify(input.token);
      if (verified.status === "invalid") {
        logger.warn("ticket verification rejected", {
          reason: "INVALID_TOKEN",
          requestId: input.requestId ?? null,
        });
        return invalidVerification("INVALID_TOKEN");
      }
      if (verified.status === "expired") {
        logger.warn("ticket verification rejected", {
          reason: "EXPIRED_TOKEN",
          requestId: input.requestId ?? null,
        });
        return invalidVerification("EXPIRED_TOKEN");
      }

      const { claims } = verified;
      const record = await repository.findById(claims.orderId);
      if (record === undefined) {
        logger.warn("ticket verification rejected", {
          reason: "ORDER_NOT_FOUND",
          orderId: claims.orderId,
          requestId: input.requestId ?? null,
        });
        return invalidVerification("ORDER_NOT_FOUND");
      }
      if (
        record.showtime.id !== claims.showtimeId ||
        record.seats.length !== claims.seatCount
      ) {
        logger.warn("ticket verification rejected", {
          reason: "INVALID_TOKEN",
          orderId: claims.orderId,
          requestId: input.requestId ?? null,
        });
        return invalidVerification("INVALID_TOKEN");
      }
      if (record.showtime.status === "cancelled") {
        logger.warn("ticket verification rejected", {
          reason: "SHOWTIME_CANCELLED",
          orderId: claims.orderId,
          requestId: input.requestId ?? null,
        });
        return invalidVerification("SHOWTIME_CANCELLED");
      }
      if (record.status !== "paid") {
        logger.warn("ticket verification rejected", {
          reason: "ORDER_NOT_PAID",
          orderId: claims.orderId,
          status: record.status,
          requestId: input.requestId ?? null,
        });
        return invalidVerification("ORDER_NOT_PAID");
      }

      logger.info("ticket verification accepted", {
        orderId: claims.orderId,
        requestId: input.requestId ?? null,
      });
      return {
        valid: true,
        reason: null,
        film: record.showtime.movieTitle,
        startsAt: record.showtime.startsAt.toISOString(),
        cinema: record.showtime.cinemaName,
        screen: record.showtime.screenName,
        seats: record.seats,
      };
    },
  };
}

export type TicketsService = ReturnType<typeof createTicketsService>;
