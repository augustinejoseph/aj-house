import { openDB } from "idb";
import type { AccessRole } from "./roles";
import type { House } from "./model";
export type Snapshot = {
  email: string;
  role?: AccessRole;
  houses: House[];
  savedAt: string;
};
let epoch = 0;
const database = () =>
  openDB("aj-house-private", 1, {
    upgrade(db) {
      db.createObjectStore("data");
      db.createObjectStore("photos");
    },
  });
export async function snapshot() {
  const db = await database();
  try {
    return (await db.get("data", "snapshot")) as Snapshot | undefined;
  } finally {
    db.close();
  }
}
export async function saveSnapshot(value: Snapshot) {
  const generation = epoch;
  const db = await database();
  try {
    if (generation !== epoch) return;
    const tx = db.transaction(["data", "photos"], "readwrite");
    const previous = (await tx.objectStore("data").get("snapshot")) as
      Snapshot | undefined;
    if (previous && previous.email !== value.email)
      await tx.objectStore("photos").clear();
    await tx.objectStore("data").put(value, "snapshot");
    const keep = new Set(
      value.houses.flatMap((h) => h.photos.map((p) => photoKey(p))),
    );
    for (const key of await tx.objectStore("photos").getAllKeys())
      if (!keep.has(String(key))) await tx.objectStore("photos").delete(key);
    await tx.done;
  } finally {
    db.close();
  }
}
export function photoKey(photo: { id: string; createdAt: string }) {
  return `${photo.id}:${photo.createdAt}`;
}
export async function cachedPhoto(key: string) {
  const db = await database();
  try {
    return (await db.get("photos", key)) as Blob | undefined;
  } finally {
    db.close();
  }
}
export async function savePhoto(
  key: string,
  blob: Blob,
  email: string,
  generation: number,
) {
  const db = await database();
  try {
    const tx = db.transaction(["data", "photos"], "readwrite");
    const value = (await tx.objectStore("data").get("snapshot")) as
      Snapshot | undefined;
    if (generation === epoch && value?.email === email)
      await tx.objectStore("photos").put(blob, key);
    await tx.done;
  } finally {
    db.close();
  }
}
export const cacheEpoch = () => epoch;
export async function clearPrivate() {
  epoch++;
  const db = await database();
  try {
    const tx = db.transaction(["data", "photos"], "readwrite");
    await tx.objectStore("data").clear();
    await tx.objectStore("photos").clear();
    await tx.done;
  } finally {
    db.close();
  }
}
export async function readiness(house: House) {
  const db = await database();
  try {
    const keys = new Set(await db.getAllKeys("photos"));
    return house.photos.every((p) => keys.has(photoKey(p)));
  } finally {
    db.close();
  }
}
