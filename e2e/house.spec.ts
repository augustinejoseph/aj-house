import type { House } from "../lib/model";
import { test, expect, type Page } from "@playwright/test";
const firstId = "a8b04acb-f472-4a26-a83c-6355a87a10b1";
const secondId = "a8b04acb-f472-4a26-a83c-6355a87a10b2";
test("Google login shows progress and allows retry after a failed request", async ({ page }) => {
  await page.route("**/api/me", (route) =>
    route.fulfill({ status: 401, json: { error: "Please sign in" } }),
  );
  await page.route("**/api/auth/providers", (route) =>
    route.fulfill({ json: { google: { id: "google", type: "oauth" } } }),
  );
  await page.route("**/api/auth/csrf", (route) =>
    route.fulfill({ json: { csrfToken: "test-token" } }),
  );
  let failRequest!: () => void;
  const pending = new Promise<void>((resolve) => { failRequest = resolve; });
  let attempts = 0;
  await page.route("**/api/auth/signin/google*", async (route) => {
    attempts++;
    await pending;
    await route.abort("failed");
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  const connecting = page.getByRole("button", { name: "Connecting to Google…" });
  await expect(connecting).toBeDisabled();
  await expect(connecting).toHaveAttribute("aria-busy", "true");
  await expect.poll(() => attempts).toBe(1);
  failRequest();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
  await expect(page.getByRole("status")).toContainText("fetch");
});
const data = {
  title: "The corner house",
  price: 7500000,
  age: 4,
  cents: 6.5,
  bedrooms: 3,
  predictedPrice: 7000000,
  builtUp: 1800,
  bathrooms: 3,
  attachedBathrooms: 2,
  address: "Kottayam",
  contact: "",
  agentId: null,
  description: "Bright rooms and a quiet lane.",
  notes: "Check water supply on the next visit.",
  mapsLink: "https://maps.app.goo.gl/test",
  youtubeLink: "",
  coverPhotoId: null,
  visitDate: "2026-12-06",
  status: "shortlisted" as const,
  archived: false,
};
function record(id: string, title: string): House {
  return {
    id,
    data: { ...data, title },
    version: 1,
    updatedBy: "family@gmail.com",
    updatedAt: "2026-12-06T10:00:00Z",
    createdAt: "2026-12-06T10:00:00Z",
    photos: [],
  };
}
async function setup(
  page: Page,
  role: "owner" | "editor" | "viewer" = "editor",
) {
  const records = [
    record(firstId, "The corner house"),
    record(secondId, "The garden house"),
  ];
  await page.route("**/api/agents", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/me", (route) =>
    route.fulfill({
      json: {
        email:
          role === "owner"
            ? "augustine.augustine4@gmail.com"
            : "family@gmail.com",
        role,
      },
    }),
  );
  await page.route("**/api/houses", async (route) => {
    if (route.request().method() === "POST") {
      const house = {
        ...record("a8b04acb-f472-4a26-a83c-6355a87a10b3", ""),
        data: route.request().postDataJSON(),
      };
      records.push(house);
      await route.fulfill({ status: 201, json: house });
    } else await route.fulfill({ json: records });
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "The house hunt." }),
  ).toBeVisible();
  return records;
}
test("browse, shortlist, compare, and required fields on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.screenshot({
    path: "test-results/house-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: "test-results/house-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("checkbox", { name: "Compare The corner house" })
    .check();
  await page
    .getByRole("checkbox", { name: "Compare The garden house" })
    .check();
  await page.getByRole("button", { name: "Compare houses →" }).click();
  await expect(
    page.getByRole("cell", { name: "₹75 lakh" }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("rowheader", { name: "Attached bathrooms" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to houses" }).click();
  await page
    .getByRole("button", { name: "Add a house", exact: false })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Seller asking price")).toHaveAttribute(
    "required",
    "",
  );
  await dialog.getByLabel("Seller asking price").fill("85");
  await dialog.getByLabel("Land area").fill("7");
  await dialog.getByRole("button", { name: "Add house →" }).click();
  await expect(page.getByRole("dialog", { name: "Add & manage photos" })).toBeVisible();
  await page.getByRole("button", { name: "Done with photos" }).click();
  await expect(
    page.getByRole("heading", { name: "House a8b04acb" }),
  ).toBeVisible();
  await expect(page.getByText("₹85 lakh")).toBeVisible();
});
test("stale save preserves the form and requires explicit reload", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "The corner house ↗" }).click();
  await page.getByRole("button", { name: "Edit details" }).click();
  await page.route(`**/api/houses/${firstId}`, (route) =>
    route.fulfill({
      status: 409,
      json: {
        error: "This house changed. Reload the latest version before saving.",
      },
    }),
  );
  await page
    .getByLabel("Visit notes & other details")
    .fill("My unsaved observation");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Reload",
  );
  await expect(page.getByLabel("Visit notes & other details")).toHaveValue(
    "My unsaved observation",
  );
  await expect(
    page.getByRole("button", { name: "Save changes" }),
  ).toBeDisabled();
});
test("production shell and private details reload offline", async ({
  page,
  context,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  });
  await page.unroute("**/api/me");
  await page.unroute("**/api/houses");
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "The house hunt." }),
  ).toBeVisible();
  await expect(page.getByText("Offline · read only")).toBeVisible();
  await page.getByRole("button", { name: "The corner house ↗" }).click();
  await expect(
    page.getByText("Check water supply on the next visit."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Edit details" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  const saved = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const request = indexedDB.open("aj-house-private", 1);
        request.onsuccess = () => {
          const db = request.result;
          const read = db
            .transaction("data")
            .objectStore("data")
            .get("snapshot");
          read.onsuccess = () => {
            resolve(read.result || null);
            db.close();
          };
        };
      }),
  );
  expect(saved).toBeNull();
});

test("archive and restore preserve the house", async ({ page }) => {
  const records = await setup(page);
  await page.route(`**/api/houses/${firstId}`, async (route) => {
    const body = route.request().postDataJSON();
    if (body.version !== records[0].version)
      return route.fulfill({ status: 409, json: { error: "Reload latest" } });
    records[0] = {
      ...records[0],
      data: body.data,
      version: records[0].version + 1,
    };
    await route.fulfill({ json: records[0] });
  });
  await page.getByRole("button", { name: "The corner house ↗" }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Restore", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Archive", exact: true }),
  ).toBeVisible();
  expect(records[0].data.archived).toBe(false);
  expect(records[0].version).toBe(3);
});
test("failed photo finalization retries the same upload and caches the result", async ({
  page,
}) => {
  const records = await setup(page);
  const sharp = (await import("sharp")).default;
  const bytes = await sharp({
    create: { width: 60, height: 40, channels: 3, background: "green" },
  })
    .jpeg()
    .toBuffer();
  const photoId = "a8b04acb-f472-4a26-a83c-6355a87a10b4";
  const ids: string[] = [];
  let attempts = 0;
  await page.route("**/api/photos", async (route) => {
    const body = route.request().postDataJSON();
    ids.push(body.id);
    await route.fulfill({
      json: { id: photoId, url: "http://localhost:3106/test-upload" },
    });
  });
  await page.route("**/test-upload", (route) => route.fulfill({ status: 200 }));
  await page.route(`**/api/photos/${photoId}`, async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({
        json: { url: "http://localhost:3106/test-photo" },
      });
    attempts++;
    if (attempts === 1)
      return route.fulfill({
        status: 500,
        json: { error: "Temporary upload failure" },
      });
    records[0].photos = [
      {
        id: photoId,
        houseId: firstId,
        ready: true,
        createdAt: "2026-12-06T10:00:00Z",
      },
    ] as never;
    await route.fulfill({ json: { ok: true } });
  });
  let downloads = 0;
  await page.route("**/test-photo", (route) => {
    downloads++;
    return route.fulfill({ body: bytes, contentType: "image/jpeg" });
  });
  await page.getByRole("button", { name: "The corner house ↗" }).click();
  await page.getByRole("button", { name: "Add photos", exact: false }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "visit.jpg",
    mimeType: "image/jpeg",
    buffer: bytes,
  });
  await expect(page.getByText("Temporary upload failure")).toBeVisible();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(
    page.getByAltText("House visit photo", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Details and all photos saved offline"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Done with photos" }).click();
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
  await page.getByRole("button", { name: "Back to houses" }).click();
  await page.getByRole("button", { name: "The corner house ↗" }).click();
  await expect(
    page.getByAltText("House visit photo", { exact: true }),
  ).toBeVisible();
  expect(downloads).toBe(1);
});

test("viewers can browse but cannot edit houses or photos", async ({
  page,
}) => {
  await setup(page, "viewer");
  await expect(page.getByText("Viewer · read only")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add a house", exact: false }).first(),
  ).toBeDisabled();
  await expect(page.getByRole("button", { name: "Manage access" })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "The corner house ↗" }).click();
  await expect(
    page.getByRole("button", { name: "Edit details" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Add photos", exact: false }),
  ).toBeDisabled();
});
test("owner grants, changes, and removes family access", async ({ page }) => {
  let members: { email: string; role: string }[] = [];
  await page.route("**/api/members", async (route) => {
    const method = route.request().method();
    if (method !== "GET") {
      const body = route.request().postDataJSON();
      members = members.filter((member) => member.email !== body.email);
      if (method === "PUT") members.push(body);
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({
      json: { owner: "augustine.augustine4@gmail.com", members },
    });
  });
  await setup(page, "owner");
  await page.getByRole("button", { name: "Manage access" }).click();
  await page.getByLabel("Google account email").fill("family@gmail.com");
  await page.getByRole("button", { name: "Grant access" }).click();
  await expect(page.getByLabel("Access for family@gmail.com")).toHaveValue(
    "viewer",
  );
  await page.getByLabel("Access for family@gmail.com").selectOption("editor");
  await expect(page.getByText("Can view and edit")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByLabel("Access for family@gmail.com")).toHaveCount(0);
  await page.getByRole("button", { name: "All houses" }).click();
  await expect(
    page.getByRole("heading", { name: "The house hunt." }),
  ).toBeVisible();
});
test("YouTube thumbnail, cover choice, and card photo arrows and swipes", async ({
  page,
}) => {
  const records = await setup(page);
  const firstPhoto = "a8b04acb-f472-4a26-a83c-6355a87a10b4";
  const secondPhoto = "a8b04acb-f472-4a26-a83c-6355a87a10b5";
  records[0].photos = [firstPhoto, secondPhoto].map((id) => ({
    id,
    houseId: firstId,
    ready: true,
    createdAt: "2026-12-06T10:00:00Z",
  }));
  records[0].data.youtubeLink = "https://youtu.be/dQw4w9WgXcQ";
  const sharp = (await import("sharp")).default;
  const bytes = await sharp({
    create: { width: 60, height: 40, channels: 3, background: "green" },
  })
    .jpeg()
    .toBuffer();
  await page.route("https://i.ytimg.com/**", (route) =>
    route.fulfill({ body: bytes, contentType: "image/jpeg" }),
  );
  await page.route("**/api/photos/*", (route) =>
    route.fulfill({ json: { url: "http://localhost:3106/test-photo" } }),
  );
  await page.route("**/test-photo", (route) =>
    route.fulfill({ body: bytes, contentType: "image/jpeg" }),
  );
  await page.route(`**/api/houses/${firstId}`, async (route) => {
    const body = route.request().postDataJSON();
    records[0] = {
      ...records[0],
      data: body.data,
      version: records[0].version + 1,
    };
    await route.fulfill({ json: records[0] });
  });
  await page.getByRole("button", { name: "Refresh ↻" }).click();
  await expect(
    page.getByAltText("YouTube house video thumbnail"),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Watch house video on YouTube" }),
  ).toHaveAttribute("href", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await page.getByRole("button", { name: "The corner house ↗" }).click();
  await page
    .getByRole("button", { name: "Set as primary photo" })
    .nth(0)
    .click();
  await expect(
    page.getByRole("button", { name: "★ Primary photo" }),
  ).toBeVisible();
  expect(records[0].data.coverPhotoId).toBe(secondPhoto);
  await page.getByRole("button", { name: "Back to houses" }).click();
  await expect(page.getByText("1 / 2")).toBeVisible();
  await page
    .getByRole("button", { name: "Next photo of The corner house" })
    .click();
  await expect(page.getByText("2 / 2")).toBeVisible();
  const photoGroup = page.getByRole("group", { name: "Photos of The corner house. Use left and right arrow keys." });
  await photoGroup.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText("1 / 2")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("2 / 2")).toBeVisible();
  const card = page.locator(".card-photo").first();
  await card.evaluate((element) => {
    const touch = (x: number) =>
      new Touch({ identifier: 1, target: element, clientX: x, clientY: 80 });
    element.dispatchEvent(
      new TouchEvent("touchstart", { bubbles: true, touches: [touch(200)] }),
    );
    element.dispatchEvent(
      new TouchEvent("touchend", {
        bubbles: true,
        changedTouches: [touch(80)],
      }),
    );
  });
  await expect(page.getByText("1 / 2")).toBeVisible();
});
test("PWA has install icons and offers installation guidance", async ({
  page,
}) => {
  await setup(page);
  const manifest = await (
    await page.request.get("/manifest.webmanifest")
  ).json();
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(
    expect.arrayContaining(["192x192", "512x512"]),
  );
  expect((await page.request.get("/icon-512.png")).ok()).toBe(true);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    "/icon-180.png",
  );
  await page.getByRole("button", { name: "Install app" }).click();
  await expect(
    page.getByText("On iPhone or iPad", { exact: false }),
  ).toBeVisible();
});

test("create an agent inline and enter prices in lakhs", async ({ page }) => {
  const records = await setup(page);
  const agent = {
    id: "a8b04acb-f472-4a26-a83c-6355a87a10b9",
    name: "Raj",
    phone: "+91 98765 43210",
  };
  let profiles: (typeof agent)[] = [];
  await page.route("**/api/agents", async (route) => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toEqual({
        name: "Raj",
        phone: "+91 98765 43210",
      });
      profiles = [agent];
      return route.fulfill({ status: 201, json: agent });
    }
    return route.fulfill({ json: profiles });
  });
  await page
    .getByRole("button", { name: "Add a house", exact: false })
    .first()
    .click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("House name").fill("Agent house");
  await editor.getByLabel("Seller asking price").fill("75.5");
  await editor.getByLabel("Expected final price").fill("70.25");
  await editor.getByLabel("Land area").fill("6.5");
  await editor
    .getByRole("combobox", { name: "Agent", exact: true })
    .selectOption("__new__");
  await editor.getByLabel("Agent name", { exact: true }).fill("Raj");
  await editor.getByLabel("Agent phone number").fill("+91 98765 43210");
  await editor.getByRole("button", { name: "Save agent", exact: true }).click();
  await expect(
    editor.getByRole("combobox", { name: "Agent", exact: true }),
  ).toHaveValue(agent.id);
  await expect(editor.getByLabel("House name")).toHaveValue("Agent house");
  await editor.getByRole("button", { name: "Add house →" }).click();
  await expect(
    page.getByRole("dialog", { name: "Add & manage photos" }),
  ).toBeVisible();
  expect(records.at(-1)?.data.price).toBe(7550000);
  expect(records.at(-1)?.data.predictedPrice).toBe(7025000);
  expect(records.at(-1)?.data.agentId).toBe(agent.id);
  await page.getByRole("button", { name: "Done with photos" }).click();
  await page.getByRole("button", { name: "Edit details" }).click();
  await expect(page.getByLabel("Seller asking price")).toHaveValue("75.5");
  await expect(page.getByLabel("Expected final price")).toHaveValue("70.25");
  await expect(
    page.getByRole("combobox", { name: "Agent", exact: true }),
  ).toHaveValue(agent.id);
});
test("photo manager lists uploaded photos, selects primary, and deletes", async ({
  page,
}) => {
  const records = await setup(page);
  const photo1 = "a8b04acb-f472-4a26-a83c-6355a87a10b4";
  const photo2 = "a8b04acb-f472-4a26-a83c-6355a87a10b5";
  records[0].photos = [photo1, photo2].map((id) => ({
    id,
    houseId: firstId,
    ready: true,
    createdAt: "2026-12-06T10:00:00Z",
  }));
  const sharp = (await import("sharp")).default;
  const bytes = await sharp({
    create: { width: 60, height: 40, channels: 3, background: "green" },
  })
    .jpeg()
    .toBuffer();
  await page.route("**/api/photos/*", async (route) => {
    if (route.request().method() === "DELETE") {
      const id = route.request().url().split("/").pop();
      records[0].photos = records[0].photos.filter((photo) => photo.id !== id);
      if (records[0].data.coverPhotoId === id)
        records[0].data.coverPhotoId = null;
      records[0].version++;
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ json: { url: "http://localhost:3106/test-photo" } });
  });
  await page.route("**/test-photo", (route) =>
    route.fulfill({ body: bytes, contentType: "image/jpeg" }),
  );
  await page.route(`**/api/houses/${firstId}`, async (route) => {
    const body = route.request().postDataJSON();
    records[0] = {
      ...records[0],
      data: body.data,
      version: records[0].version + 1,
    };
    await route.fulfill({ json: records[0] });
  });
  await page.getByRole("button", { name: "Refresh ↻" }).click();
  await page.getByRole("button", { name: "The corner house ↗" }).click();
  await page.getByRole("button", { name: "Add photos", exact: false }).click();
  const manager = page.getByRole("dialog", { name: "Add & manage photos" });
  await expect(
    manager.getByAltText("House visit photo", { exact: true }),
  ).toHaveCount(2);
  await manager.getByRole("button", { name: "Set as primary photo" }).click();
  expect(records[0].data.coverPhotoId).toBe(photo2);
  await expect(
    manager.getByRole("button", { name: "★ Primary photo" }),
  ).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await manager
    .locator(".gallery-photo")
    .nth(1)
    .getByRole("button", { name: "Delete photo" })
    .click();
  await expect(
    manager.getByAltText("House visit photo", { exact: true }),
  ).toHaveCount(1);
  await expect(
    manager.getByRole("button", { name: "★ Primary photo" }),
  ).toBeVisible();
  expect(records[0].data.coverPhotoId).toBeNull();
  await page.getByRole("button", { name: "Done with photos" }).click();
});

test("card shortlist toggles persist without opening details, and the card opens details", async ({ page }) => {
  const records = await setup(page);
  await page.route(`**/api/houses/${firstId}`, async (route) => {
    const body = route.request().postDataJSON();
    expect(body.version).toBe(records[0].version);
    records[0] = { ...records[0], data: body.data, version: records[0].version + 1 };
    await route.fulfill({ json: records[0] });
  });
  const card = page.locator(".house-card").first();
  await card.getByRole("button", { name: "Remove from shortlist" }).click();
  await expect(card.getByRole("button", { name: "♡ Shortlist", exact: true })).toBeEnabled();
  expect(records[0].data.status).toBe("visited");
  await card.getByRole("button", { name: "♡ Shortlist", exact: true }).click();
  await expect(card.getByRole("button", { name: "Remove from shortlist" })).toBeEnabled();
  expect(records[0].data.status).toBe("shortlisted");
  await page.reload();
  await expect(card.getByRole("button", { name: "Remove from shortlist" })).toBeVisible();
  await card.locator(".locality").click();
  await expect(page.getByRole("heading", { name: "The corner house" })).toBeVisible();
});
