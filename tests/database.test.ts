import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../lib/db";
import { agents, members } from "../lib/schema";
import { roleForEmail } from "../lib/access";
import { OWNER_EMAIL } from "../lib/roles";
it.skipIf(process.env.DB_INTEGRATION !== "1")(
  "local migrated database enforces persisted roles and revocation",
  async () => {
    const target = new URL(process.env.DATABASE_URL!);
    expect(["localhost", "127.0.0.1"]).toContain(target.hostname);
    expect(target.pathname).toBe("/aj_house");
    const email = `test-${randomUUID()}@example.test`;
    try {
      expect(await roleForEmail(OWNER_EMAIL)).toBe("owner");
      expect(await roleForEmail(email)).toBeNull();
      await db()
        .insert(members)
        .values({ email, role: "viewer", grantedBy: OWNER_EMAIL });
      expect(await roleForEmail(email.toUpperCase())).toBe("viewer");
      await db()
        .update(members)
        .set({ role: "editor" })
        .where(eq(members.email, email));
      expect(await roleForEmail(email)).toBe("editor");
      await db().delete(members).where(eq(members.email, email));
      expect(await roleForEmail(email)).toBeNull();
    } finally {
      await db().delete(members).where(eq(members.email, email));
    }
  },
);

it.skipIf(process.env.DB_INTEGRATION !== "1")(
  "local migration stores named agent profiles with optional phone numbers",
  async () => {
    const target = new URL(process.env.DATABASE_URL!);
    expect(["localhost", "127.0.0.1"]).toContain(target.hostname);
    expect(target.pathname).toBe("/aj_house");
    const id = randomUUID();
    try {
      await db().insert(agents).values({ id, name: "Temporary agent test" });
      const [agent] = await db().select().from(agents).where(eq(agents.id, id));
      expect(agent.name).toBe("Temporary agent test");
      expect(agent.phone).toBe("");
    } finally {
      await db().delete(agents).where(eq(agents.id, id));
    }
  },
);
