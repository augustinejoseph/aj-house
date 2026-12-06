import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { houses, photos } from "@/lib/schema";
import { endpoint, HttpError, json } from "@/lib/api";
import { storage } from "@/lib/storage";
async function photo(request: Request) {
  const id = z.uuid().parse(new URL(request.url).pathname.split("/").pop());
  const [row] = await db().select().from(photos).where(eq(photos.id, id));
  if (!row) throw new HttpError(404, "Photo not found");
  return row;
}
export const GET = endpoint(async (request) => {
  const row = await photo(request);
  if (!row.ready) throw new HttpError(404, "Photo upload is not complete");
  return json({ url: await storage.read(row.key) });
});
export const POST = endpoint(async (request, email) => {
  const row = await photo(request);
  if (row.ready) return json({ ok: true });
  let bytes: Buffer;
  try {
    bytes = await storage.validated(row.key, row.size);
  } catch {
    throw new HttpError(
      400,
      "Photo validation failed. Retry the upload with a supported JPEG image.",
    );
  }
  // The signed upload stays valid briefly: publish a separate immutable, validated object.
  const key = `photos/${row.houseId}/${randomUUID()}.jpg`;
  await storage.put(key, bytes);
  let accepted = false;
  try {
    await db().transaction(async (tx) => {
      const changed = await tx
        .update(photos)
        .set({ key, size: bytes.length, ready: true })
        .where(and(eq(photos.id, row.id), eq(photos.ready, false)))
        .returning();
      if (!changed.length) return;
      accepted = true;
      await tx
        .update(houses)
        .set({
          version: sql`${houses.version} + 1`,
          updatedAt: new Date(),
          updatedBy: email,
        })
        .where(eq(houses.id, row.houseId));
    });
  } catch (error) {
    await storage.remove(key);
    throw error;
  }
  if (!accepted) await storage.remove(key);
  // Staging objects also expire via the bucket lifecycle rule.
  await storage.remove(row.key).catch(() => {});
  return json({ ok: true });
});
export const DELETE = endpoint(async (request, email) => {
  const row = await photo(request);
  if (new URL(request.url).searchParams.get("pending") === "true" && row.ready)
    return json({ ok: true });
  // Delete bytes first so failed storage deletion remains retryable.
  await storage.remove(row.key);
  await db().transaction(async (tx) => {
    const removed = await tx
      .delete(photos)
      .where(and(eq(photos.id, row.id), eq(photos.key, row.key)))
      .returning();
    if (removed.length && row.ready)
      await tx
        .update(houses)
        .set({
          data: sql`CASE WHEN ${houses.data}->>'coverPhotoId' = ${row.id} THEN ${houses.data} || '{"coverPhotoId":null}'::jsonb ELSE ${houses.data} END`,
          version: sql`${houses.version} + 1`,
          updatedAt: new Date(),
          updatedBy: email,
        })
        .where(eq(houses.id, row.houseId));
  });
  return json({ ok: true });
});
