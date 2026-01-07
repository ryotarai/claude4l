import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import YAML from "yaml";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  server: z.object({
    port: z.number().default(3000),
    publicUrl: z.string().default("http://localhost:3000"),
  }),
  linear: z.object({
    oauth: z.object({
      clientId: z.string(),
      clientSecret: z.string(),
    }),
    webhook: z.object({
      secret: z.string(),
    }),
  }),
  infra: z.object({
    type: z.enum(["local"]),
    local: z.object({
      env: z.record(z.string()).default({}),
    }).optional(),
  }).default({ type: "local" }),
  agent: z.object({
    secret: z.string().default("test-secret"),
  }),
});

const loadConfig = () => {
  const configPath = path.resolve(process.cwd(), "config.yaml");
  if (fs.existsSync(configPath)) {
    try {
      const fileContent = fs.readFileSync(configPath, "utf8");
      return YAML.parse(fileContent) || {};
    } catch (e) {
      console.warn("Failed to load config.yaml", e);
    }
  }
  return {};
};

export const config = envSchema.parse(loadConfig());
