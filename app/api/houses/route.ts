import { randomUUID } from "node:crypto";
import { eq, desc } from "drizzle-orm";
import { db } from "@/lib/db";
import { houses, photos, agents } from "@/lib/schema";
import { selectedAgent } from "@/lib/agent-store";
import { houseInput } from "@/lib/model";
import { endpoint, HttpError, json } from "@/lib/api";
export const GET = endpoint(async () => {
  const records = await db()
    .select()
    .from(houses)
    .orderBy(desc(houses.updatedAt));
  const images = await db()
    .select({
      id: photos.id,
      houseId: photos.houseId,
      ready: photos.ready,
      createdAt: photos.createdAt,
    })
    .from(photos)
    .where(eq(photos.ready, true))
    .orderBy(photos.createdAt);
  const profiles = await db().select().from(agents).orderBy(agents.name);
  const byId = new Map(profiles.map((agent) => [agent.id, agent]));
  return json(
    records.map((h) => ({
      ...h,
      data: houseInput.parse(h.data),
      agent: h.data.agentId ? (byId.get(h.data.agentId) ?? null) : null,
      photos: images.filter((p) => p.houseId === h.id),
    })),
  );
});
export const POST = endpoint(async (request, email) => {
  const data = houseInput.parse(await request.json());
  if (data.coverPhotoId)
    throw new HttpError(
      400,
      "Add the house and photos before choosing a cover.",
    );
  const agent = await selectedAgent(data.agentId);
  const [house] = await db()
    .insert(houses)
    .values({ id: randomUUID(), data, updatedBy: email })
    .returning();
  return json({ ...house, agent, photos: [] }, 201);
});
