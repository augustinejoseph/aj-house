import { z } from "zod";
import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { members } from "@/lib/schema";
import { endpoint, json } from "@/lib/api";
import { OWNER_EMAIL, normalizeEmail } from "@/lib/roles";
const emailInput = z
  .string()
  .trim()
  .toLowerCase()
  .email()
  .max(320)
  .refine(
    (email) => email !== OWNER_EMAIL,
    "The owner cannot be changed or removed",
  );
export const GET = endpoint(
  async () =>
    json({
      owner: OWNER_EMAIL,
      members: await db().select().from(members).orderBy(asc(members.email)),
    }),
  { ownerOnly: true },
);
export const PUT = endpoint(
  async (request, email) => {
    const body = z
      .object({ email: emailInput, role: z.enum(["viewer", "editor"]) })
      .parse(await request.json());
    await db()
      .insert(members)
      .values({ ...body, grantedBy: email })
      .onConflictDoUpdate({
        target: members.email,
        set: { role: body.role, grantedBy: email, updatedAt: new Date() },
      });
    return json({ ok: true });
  },
  { ownerOnly: true },
);
export const DELETE = endpoint(
  async (request) => {
    const body = z.object({ email: emailInput }).parse(await request.json());
    await db()
      .delete(members)
      .where(eq(members.email, normalizeEmail(body.email)));
    return json({ ok: true });
  },
  { ownerOnly: true },
);
