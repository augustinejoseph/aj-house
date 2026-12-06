import { eq } from "drizzle-orm";
import { db } from "./db";
import { members } from "./schema";
import { OWNER_EMAIL, normalizeEmail, type AccessRole } from "./roles";
export async function roleForEmail(
  email: string | null | undefined,
): Promise<AccessRole | null> {
  if (!email) return null;
  const normalized = normalizeEmail(email);
  if (normalized === OWNER_EMAIL) return "owner";
  const [member] = await db()
    .select()
    .from(members)
    .where(eq(members.email, normalized));
  return member?.role ?? null;
}
