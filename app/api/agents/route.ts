import { randomUUID } from "node:crypto";
import { asc } from "drizzle-orm";
import { db } from "@/lib/db";
import { agents } from "@/lib/schema";
import { agentInput } from "@/lib/model";
import { endpoint, json } from "@/lib/api";
export const GET = endpoint(async () =>
  json(await db().select().from(agents).orderBy(asc(agents.name))),
);
export const POST = endpoint(async (request) => {
  const data = agentInput.parse(await request.json());
  const [agent] = await db()
    .insert(agents)
    .values({ id: randomUUID(), ...data })
    .returning();
  return json(agent, 201);
});
