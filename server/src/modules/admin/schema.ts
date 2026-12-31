import { z } from "zod";

export const showtimeIdParamSchema = z.uuid("Invalid id");
export const orderIdParamSchema = z.uuid("Invalid id");
