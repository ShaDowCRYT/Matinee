import { SignJWT, jwtVerify } from "jose";

export interface TicketSignerConfig {
  secret: string;
}

export interface TicketClaims {
  orderId: string;
  showtimeId: string;
  seatCount: number;
  iat: number;
  exp: number;
}

export type TicketVerifyResult =
  | { status: "valid"; claims: TicketClaims }
  | { status: "expired" }
  | { status: "invalid" };

export interface TicketSigner {
  sign(input: { orderId: string; showtimeId: string; seatCount: number; expiresAt: Date }): Promise<string>;
  verify(token: string): Promise<TicketVerifyResult>;
}

export function createTicketSigner(config: TicketSignerConfig): TicketSigner {
  const key = new TextEncoder().encode(config.secret);

  return {
    async sign(input) {
      return new SignJWT({
        orderId: input.orderId,
        showtimeId: input.showtimeId,
        seatCount: input.seatCount,
      })
        .setProtectedHeader({ alg: "HS256", typ: "JWT" })
        .setIssuedAt()
        .setExpirationTime(Math.floor(input.expiresAt.getTime() / 1000))
        .sign(key);
    },

    async verify(token) {
      try {
        const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
        if (
          typeof payload.orderId !== "string" ||
          typeof payload.showtimeId !== "string" ||
          typeof payload.seatCount !== "number" ||
          !Number.isInteger(payload.seatCount) ||
          payload.seatCount <= 0 ||
          typeof payload.iat !== "number" ||
          typeof payload.exp !== "number"
        ) {
          return { status: "invalid" };
        }
        return {
          status: "valid",
          claims: {
            orderId: payload.orderId,
            showtimeId: payload.showtimeId,
            seatCount: payload.seatCount,
            iat: payload.iat,
            exp: payload.exp,
          },
        };
      } catch (error) {
        if (error instanceof Error && error.name === "JWTExpired") {
          return { status: "expired" };
        }
        return { status: "invalid" };
      }
    },
  };
}
