import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { houses, photos } from "@/lib/schema";
import { endpoint, HttpError, json } from "@/lib/api";
import { storage, MAX_PHOTO_BYTES } from "@/lib/storage";
export const POST = endpoint(async (request) => {
  const body = z
    .object({
      id: z.uuid(),
      houseId: z.uuid(),
      size: z.number().int().positive().max(MAX_PHOTO_BYTES),
    })
    .parse(await request.json());
  const [house] = await db()
    .select()
    .from(houses)
    .where(eq(houses.id, body.houseId));
  if (!house) throw new HttpError(404, "House not found");
  const id = body.id;
  const key = `staging/${body.houseId}/${id}.jpg`;
  await db()
    .insert(photos)
    .values({ id, houseId: body.houseId, key, size: body.size })
    .onConflictDoNothing();
  const [existing] = await db().select().from(photos).where(eq(photos.id, id));
  if (
    !existing ||
    existing.houseId !== body.houseId ||
    (!existing.ready && existing.size !== body.size)
  )
    throw new HttpError(
      409,
      "This upload ID is already in use. Reselect the photo.",
    );
  if (existing.ready) return json({ id, ready: true });
  return json({ id, url: await storage.upload(key, body.size) }, 201);
});
