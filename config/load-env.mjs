import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "dotenv";
let raw = process.env.APP_CONFIG;
if (raw === undefined) {
  const path = resolve(
    process.cwd(),
    existsSync(".env.local") ? ".env.local" : ".env",
  );
  if (existsSync(path)) {
    const values = parse(readFileSync(path));
    for (const [key, value] of Object.entries(values))
      process.env[key] ??= value;
    raw = process.env.APP_CONFIG;
  }
}
if (raw !== undefined) {
  const config = JSON.parse(raw);
  if (!config || typeof config !== "object" || Array.isArray(config))
    throw new Error("APP_CONFIG must be an object");
  for (const [key, value] of Object.entries(config)) {
    if (typeof value !== "string")
      throw new Error(`APP_CONFIG.${key} must be a string`);
    process.env[key] ??= value;
  }
}
