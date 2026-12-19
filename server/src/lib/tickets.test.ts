import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";

import { createTicketSigner } from "./tickets.js";

const secret = "test-ticket-secret-12345678901234567890";
const expiresAt = new Date("2099-01-03T10:00:00.000Z");
const input = {
  orderId: "11111111-1111-4111-8111-111111111111",
  showtimeId: "22222222-2222-4222-8222-222222222222",
  seatCount: 2,
  expiresAt,
};

function tamper(token: string): string {
  const parts = token.split(".");
  const signature = parts[2];
  if (parts.length !== 3 || signature === undefined) {
    throw new Error("invalid test token");
  }
  parts[2] = `${signature.slice(0, -1)}${signature.endsWith("A") ? "B" : "A"}`;
  return parts.join(".");
}

describe("ticket signer", () => {
  it("signs and verifies the ticket claims", async () => {
    const signer = createTicketSigner({ secret });
    const token = await signer.sign(input);

    await expect(signer.verify(token)).resolves.toEqual({
      status: "valid",
      claims: {
        orderId: input.orderId,
        showtimeId: input.showtimeId,
        seatCount: 2,
        iat: expect.any(Number),
        exp: Math.floor(expiresAt.getTime() / 1000),
      },
    });
  });

  it("rejects a tampered token", async () => {
    const signer = createTicketSigner({ secret });
    const token = await signer.sign(input);

    await expect(signer.verify(tamper(token))).resolves.toEqual({ status: "invalid" });
  });

  it("rejects a token from another secret", async () => {
    const token = await createTicketSigner({ secret }).sign(input);
    const other = createTicketSigner({ secret: `${secret}-other` });

    await expect(other.verify(token)).resolves.toEqual({ status: "invalid" });
  });

  it("rejects an access token issued with different claims", async () => {
    const key = new TextEncoder().encode(secret);
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer("rota")
      .setAudience("rota-app")
      .setSubject(input.orderId)
      .setIssuedAt()
      .setExpirationTime("15m")
      .sign(key);

    await expect(createTicketSigner({ secret }).verify(token)).resolves.toEqual({
      status: "invalid",
    });
  });

  it("reports an expired token separately", async () => {
    const signer = createTicketSigner({ secret });
    const token = await signer.sign({ ...input, expiresAt: new Date("2000-01-02T10:00:00.000Z") });

    await expect(signer.verify(token)).resolves.toEqual({ status: "expired" });
  });

  it("rejects a token with missing ticket claims", async () => {
    const key = new TextEncoder().encode(secret);
    const token = await new SignJWT({ orderId: input.orderId })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuedAt()
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(key);

    await expect(createTicketSigner({ secret }).verify(token)).resolves.toEqual({
      status: "invalid",
    });
  });
});
