import { z } from "zod";
import { PASSWORD_EMAIL_MAX_LENGTH, PASSWORD_MAX_LENGTH } from "./passwordPolicy.js";

export const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email").max(PASSWORD_EMAIL_MAX_LENGTH),
  password: z.string().max(PASSWORD_MAX_LENGTH),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email").max(PASSWORD_EMAIL_MAX_LENGTH),
  password: z.string().max(PASSWORD_MAX_LENGTH),
});

export type Credentials = z.infer<typeof signupSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(20).max(200),
});
