import "dotenv/config";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
function localSecret() {
  if (process.env.NODE_ENV === "production") throw Error("JWT_SECRET required");
  mkdirSync(".data", { recursive: true });
  const file = ".data/jwt";
  if (!existsSync(file))
    writeFileSync(file, randomBytes(48).toString("hex"), {
      mode: 0o600,
      flag: "wx",
    });
  return readFileSync(file, "utf8");
}
export const config = z
  .object({
    PORT: z.coerce.number().int().positive().max(65535).default(3000),
    BIND_HOST: z.enum(["127.0.0.1", "0.0.0.0"]).optional(),
    JWT_SECRET: z.string().min(32),
    MONGODB_URI: z
      .string()
      .regex(/^mongodb(\+srv)?:\/\//)
      .optional(),
    ENABLE_LLM: z.enum(["true", "false"]).default("false"),
    GROQ_MODEL: z.string().trim().min(1).default("openai/gpt-oss-120b"),
    GROQ_API_KEY: z.string().trim().optional(),
    INPUT_USD_PER_M: z.coerce.number().nonnegative().default(0.33),
    CACHED_INPUT_USD_PER_M: z.coerce.number().nonnegative().default(0.17),
    OUTPUT_USD_PER_M: z.coerce.number().nonnegative().default(0.71),
  })
  .parse({
    ...process.env,
    JWT_SECRET: process.env.JWT_SECRET || localSecret(),
  });
if (config.ENABLE_LLM === "true" && !config.GROQ_API_KEY)
  throw Error("GROQ_API_KEY required for LLM");
export const GROQ_BASE = "https://api.groq.com/openai/v1";
