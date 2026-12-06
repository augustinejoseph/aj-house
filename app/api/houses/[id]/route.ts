import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { houses, photos } from "@/lib/schema";
import { selectedAgent } from "@/lib/agent-store";
import { houseInput } from "@/lib/model";
import { endpoint, HttpError, json } from "@/lib/api";
export const PUT = endpoint(async (request, email) => {
  const id = z.uuid().parse(new URL(request.url).pathname.split("/").pop());
  const body = z
    .object({ version: z.number().int().positive(), data: houseInput })
    .parse(await request.json());
  const agent = await selectedAgent(body.data.agentId);
  if (body.data.coverPhotoId) {
    const [cover] = await db()
      .select()
      .from(photos)
      .where(
        and(
          eq(photos.id, body.data.coverPhotoId),
          eq(photos.houseId, id),
          eq(photos.ready, true),
        ),
      );
    if (!cover)
      throw new HttpError(
        400,
        "Choose an uploaded photo belonging to this house.",
      );
  }
  const [house] = await db()
    .update(houses)
    .set({
      data: body.data,
      version: sql`${houses.version} + 1`,
      updatedAt: new Date(),
      updatedBy: email,
    })
    .where(and(eq(houses.id, id), eq(houses.version, body.version)))
    .returning();
  if (!house)
    throw new HttpError(
      409,
      "This house changed since you opened it. Reload the latest version before saving. Your unsaved form is still here.",
    );
  const images = await db()
    .select({
      id: photos.id,
      houseId: photos.houseId,
      ready: photos.ready,
      createdAt: photos.createdAt,
    })
    .from(photos)
    .where(and(eq(photos.houseId, id), eq(photos.ready, true)))
    .orderBy(photos.createdAt);
  return json({ ...house, agent, photos: images });
});
