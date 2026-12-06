import "fake-indexeddb/auto";
import { beforeEach, expect, it } from "vitest";
import {
  cachedPhoto,
  cacheEpoch,
  clearPrivate,
  photoKey,
  readiness,
  savePhoto,
  saveSnapshot,
  snapshot,
} from "../lib/offline";
import { emptyHouse, type House } from "../lib/model";
const photo = {
  id: "photo-1",
  houseId: "house-1",
  ready: true,
  createdAt: "2026-12-06T00:00:00Z",
};
const house: House = {
  id: "house-1",
  data: { ...emptyHouse, price: 1, cents: 1 },
  version: 1,
  updatedBy: "a@gmail.com",
  updatedAt: photo.createdAt,
  createdAt: photo.createdAt,
  photos: [photo],
};
const copy = {
  email: "a@gmail.com",
  houses: [house],
  savedAt: photo.createdAt,
};
beforeEach(clearPrivate);
it("keeps details and marks readiness only after every photo is cached", async () => {
  await saveSnapshot(copy);
  expect((await snapshot())?.houses[0].data.price).toBe(1);
  expect(await readiness(house)).toBe(false);
  await savePhoto(
    photoKey(photo),
    new Blob(["jpeg"]),
    copy.email,
    cacheEpoch(),
  );
  expect(await readiness(house)).toBe(true);
});
it("prunes removed photo versions", async () => {
  await saveSnapshot(copy);
  await savePhoto(photoKey(photo), new Blob(["old"]), copy.email, cacheEpoch());
  await saveSnapshot({
    ...copy,
    houses: [{ ...house, photos: [{ ...photo, createdAt: "new" }] }],
  });
  expect(await cachedPhoto(photoKey(photo))).toBeUndefined();
});
it("clears private data and rejects late downloads after sign out", async () => {
  await saveSnapshot(copy);
  const generation = cacheEpoch();
  await clearPrivate();
  await savePhoto(photoKey(photo), new Blob(["late"]), copy.email, generation);
  expect(await snapshot()).toBeUndefined();
  expect(await cachedPhoto(photoKey(photo))).toBeUndefined();
});
it("does not let a previous account download repopulate another account cache", async () => {
  await saveSnapshot(copy);
  const generation = cacheEpoch();
  await saveSnapshot({ ...copy, email: "b@gmail.com" });
  await savePhoto(
    photoKey(photo),
    new Blob(["private"]),
    copy.email,
    generation,
  );
  expect(await cachedPhoto(photoKey(photo))).toBeUndefined();
});
it("propagates storage failures so the UI can report missing offline readiness", async () => {
  const { vi } = await import("vitest");
  const spy = vi
    .spyOn(IDBObjectStore.prototype, "put")
    .mockImplementationOnce(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
  await expect(saveSnapshot(copy)).rejects.toThrow("Full");
  spy.mockRestore();
});
