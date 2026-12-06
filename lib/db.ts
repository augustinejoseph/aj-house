import "../config/load-env.mjs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
let connection: ReturnType<typeof postgres> | undefined;
export function db() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing");
  connection ??= postgres(process.env.DATABASE_URL, { max: 3, prepare: false });
  return drizzle(connection);
}
