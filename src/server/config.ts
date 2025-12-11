import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  PORT: z.string().default("3000"),
  LINEAR_CLIENT_ID: z.string(),
  LINEAR_CLIENT_SECRET: z.string(),
  LINEAR_WEBHOOK_SECRET: z.string(),
  PUBLIC_URL: z.string().default("http://localhost:3000"),
  AGENT_SECRET: z.string().default("test-secret"), // Shared secret for agent authentication
});

export const config = envSchema.parse(process.env);
