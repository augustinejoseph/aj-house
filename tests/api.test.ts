import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  email: "family@gmail.com",
  role: "editor" as "owner" | "editor" | "viewer" | null,
  rows: [] as unknown[],
  updates: [] as unknown[],
  inserts: [] as unknown[],
  storage: {
    read: vi.fn(async () => "https://private.example/signed"),
    upload: vi.fn(async () => "https://private.example/upload"),
    validated: vi.fn(async () => Buffer.from("valid")),
    put: vi.fn(async () => ({})),
    remove: vi.fn(async () => ({})),
  },
}));
vi.mock("../auth", () => ({
  auth: async () => ({ user: { email: state.email } }),
}));
vi.mock("../lib/access", () => ({
  roleForEmail: async (email: string) =>
    email === "augustine.augustine4@gmail.com"
      ? "owner"
      : email === "family@gmail.com"
        ? state.role
        : null,
}));
vi.mock("../lib/storage", () => ({
  storage: state.storage,
  MAX_PHOTO_BYTES: 2097152,
}));
vi.mock("../lib/db", () => {
  const select = () => ({
    from: () => ({
      where: () => ({
        orderBy: async () => state.rows,
        then: (resolve: (v: unknown[]) => unknown) =>
          Promise.resolve(state.rows).then(resolve),
      }),
      orderBy: async () => state.rows,
    }),
  });
  const update = () => ({
    set: (value: unknown) => {
      state.updates.push(value);
      return {
        where: () => ({
          returning: async () => state.rows,
          then: (resolve: (v: unknown[]) => unknown) =>
            Promise.resolve(state.rows).then(resolve),
        }),
      };
    },
  });
  const insert = () => ({
    values: (value: unknown) => {
      state.inserts.push(value);
      return {
        onConflictDoNothing: async () => {},
        onConflictDoUpdate: async () => {},
        returning: async () => state.rows,
      };
    },
  });
  const remove = () => ({
    where: () => ({ returning: async () => state.rows }),
  });
  const database = {
    select,
    update,
    insert,
    delete: remove,
    transaction: async (fn: (tx: unknown) => unknown) => fn(database),
  };
  return { db: () => database };
});
import { GET as list, POST as create } from "../app/api/houses/route";
import { PUT as update } from "../app/api/houses/[id]/route";
import { POST as upload } from "../app/api/photos/route";
import {
  GET as read,
  POST as finalize,
  DELETE as remove,
} from "../app/api/photos/[id]/route";
import {
  GET as memberList,
  PUT as grant,
  DELETE as revoke,
} from "../app/api/members/route";
import { GET as agentList, POST as createAgent } from "../app/api/agents/route";
import { emptyHouse } from "../lib/model";
const id = "a8b04acb-f472-4a26-a83c-6355a87a10b1";
const request = (
  path: string,
  method = "GET",
  body?: unknown,
  origin = "http://localhost:3006",
) =>
  new Request(`http://localhost:3006${path}`, {
    method,
    headers: { origin, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
beforeEach(() => {
  state.role = "editor";
  process.env.AUTH_URL = "http://localhost:3006";
  state.email = "family@gmail.com";
  state.rows = [];
  state.updates = [];
  state.inserts = [];
  vi.clearAllMocks();
});
describe("family authorization", () => {
  it("allows approved family to list records", async () =>
    expect((await list(request("/api/houses"))).status).toBe(200));
  it("checks every house and photo operation before database or storage access", async () => {
    state.email = "stranger@gmail.com";
    for (const [fn, path, method] of [
      [list, "/api/houses", "GET"],
      [create, "/api/houses", "POST"],
      [update, `/api/houses/${id}`, "PUT"],
      [upload, "/api/photos", "POST"],
      [read, `/api/photos/${id}`, "GET"],
      [finalize, `/api/photos/${id}`, "POST"],
      [remove, `/api/photos/${id}`, "DELETE"],
    ] as const)
      expect(
        (await fn(request(path, method, method === "GET" ? undefined : {})))
          .status,
      ).toBe(401);
    expect(state.updates).toHaveLength(0);
    expect(state.storage.read).not.toHaveBeenCalled();
    expect(state.storage.upload).not.toHaveBeenCalled();
    expect(state.storage.remove).not.toHaveBeenCalled();
  });
  it("rejects cross-origin mutations", async () =>
    expect(
      (await create(request("/api/houses", "POST", {}, "https://evil.example")))
        .status,
    ).toBe(403));
  it("rechecks revoked membership even for an existing session", async () => {
    state.role = null;
    expect((await list(request("/api/houses"))).status).toBe(401);
  });
});
it("returns 409 without overwriting when the expected version is stale", async () => {
  const result = await update(
    request(`/api/houses/${id}`, "PUT", {
      version: 1,
      data: { ...emptyHouse, price: 1, cents: 1 },
    }),
  );
  expect(result.status).toBe(409);
  expect(await result.json()).toHaveProperty(
    "error",
    expect.stringContaining("Reload"),
  );
});
it("validates required input on the server", async () =>
  expect(
    (await create(request("/api/houses", "POST", { price: 1 }))).status,
  ).toBe(400));
it("never signs incomplete or missing photos", async () => {
  expect((await read(request(`/api/photos/${id}`))).status).toBe(404);
  state.rows = [{ id, ready: false }];
  expect((await read(request(`/api/photos/${id}`))).status).toBe(404);
  expect(state.storage.read).not.toHaveBeenCalled();
});
it("only returns short-lived signed photo URLs after authorization", async () => {
  state.rows = [{ id, ready: true, key: "photos/private.jpg" }];
  const response = await read(request(`/api/photos/${id}`));
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(state.storage.read).toHaveBeenCalledWith("photos/private.jpg");
});
it("rejects excess upload sizes before signing", async () =>
  expect(
    (
      await upload(
        request("/api/photos", "POST", { houseId: id, size: 2097153 }),
      )
    ).status,
  ).toBe(400));
it("does not publish a rejected upload", async () => {
  state.rows = [
    { id, houseId: id, key: "staging/p.jpg", size: 5, ready: false },
  ];
  state.storage.validated.mockRejectedValueOnce(new Error("bad bytes"));
  expect((await finalize(request(`/api/photos/${id}`, "POST"))).status).toBe(
    400,
  );
  expect(state.storage.put).not.toHaveBeenCalled();
  expect(state.updates).toHaveLength(0);
});
it("retries finalization safely when the photo is already ready", async () => {
  state.rows = [{ id, ready: true }];
  expect((await finalize(request(`/api/photos/${id}`, "POST"))).status).toBe(
    200,
  );
  expect(state.storage.validated).not.toHaveBeenCalled();
});

it("creates a valid house with server-generated identity", async () => {
  state.rows = [
    { id, data: { ...emptyHouse, price: 5000000, cents: 5 }, version: 1 },
  ];
  const response = await create(
    request(
      "/api/houses",
      "POST",
      state.rows[0] && { ...emptyHouse, price: 5000000, cents: 5 },
    ),
  );
  expect(response.status).toBe(201);
  expect(state.inserts[0]).toHaveProperty("updatedBy", "family@gmail.com");
});
it("can archive and restore through versioned updates", async () => {
  for (const archived of [true, false]) {
    state.rows = [
      { id, version: 2, data: { ...emptyHouse, price: 1, cents: 1, archived } },
    ];
    const response = await update(
      request(`/api/houses/${id}`, "PUT", {
        version: 1,
        data: { ...emptyHouse, price: 1, cents: 1, archived },
      }),
    );
    expect(response.status).toBe(200);
    expect(state.updates.at(-1)).toHaveProperty("data.archived", archived);
  }
});
it("does not issue a second upload URL after an ambiguous successful upload", async () => {
  state.rows = [{ id, houseId: id, ready: true }];
  const response = await upload(
    request("/api/photos", "POST", { id, houseId: id, size: 100 }),
  );
  expect(await response.json()).toEqual({ id, ready: true });
  expect(state.storage.upload).not.toHaveBeenCalled();
});
it("publishes validated bytes separately and increments the house version", async () => {
  state.rows = [
    { id, houseId: id, key: "staging/p.jpg", size: 5, ready: false },
  ];
  expect((await finalize(request(`/api/photos/${id}`, "POST"))).status).toBe(
    200,
  );
  expect(state.storage.put).toHaveBeenCalledWith(
    expect.stringMatching(/^photos\//),
    expect.any(Buffer),
  );
  expect(state.updates[0]).toHaveProperty("ready", true);
  expect(state.updates[1]).toHaveProperty("updatedBy", "family@gmail.com");
});
it("removing a failed queue item does not delete an already completed photo", async () => {
  state.rows = [{ id, ready: true }];
  expect(
    (await remove(request(`/api/photos/${id}?pending=true`, "DELETE"))).status,
  ).toBe(200);
  expect(state.storage.remove).not.toHaveBeenCalled();
});

it("viewers can read but every mutation is forbidden", async () => {
  state.role = "viewer";
  expect((await list(request("/api/houses"))).status).toBe(200);
  for (const [fn, path, method] of [
    [create, "/api/houses", "POST"],
    [update, `/api/houses/${id}`, "PUT"],
    [upload, "/api/photos", "POST"],
    [finalize, `/api/photos/${id}`, "POST"],
    [remove, `/api/photos/${id}`, "DELETE"],
  ] as const)
    expect((await fn(request(path, method, {}))).status).toBe(403);
  expect(state.inserts).toHaveLength(0);
  expect(state.updates).toHaveLength(0);
  expect(state.storage.remove).not.toHaveBeenCalled();
});
it("only the owner can list, grant, or revoke access", async () => {
  for (const role of ["viewer", "editor"] as const) {
    state.role = role;
    expect((await memberList(request("/api/members"))).status).toBe(403);
    expect(
      (
        await grant(
          request("/api/members", "PUT", {
            email: "new@gmail.com",
            role: "editor",
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await revoke(
          request("/api/members", "DELETE", { email: "new@gmail.com" }),
        )
      ).status,
    ).toBe(403);
  }
});
it("the permanent owner can grant normalized viewer/editor access", async () => {
  state.email = "augustine.augustine4@gmail.com";
  expect(
    (
      await grant(
        request("/api/members", "PUT", {
          email: " NEW@GMAIL.COM ",
          role: "viewer",
        }),
      )
    ).status,
  ).toBe(200);
  expect(state.inserts[0]).toHaveProperty("email", "new@gmail.com");
  expect(state.inserts[0]).toHaveProperty("role", "viewer");
  expect(
    (
      await grant(
        request("/api/members", "PUT", {
          email: "new@gmail.com",
          role: "owner",
        }),
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await revoke(
        request("/api/members", "DELETE", {
          email: "augustine.augustine4@gmail.com",
        }),
      )
    ).status,
  ).toBe(400);
});
it("rejects a cover photo that does not belong to the house", async () => {
  state.rows = [];
  expect(
    (
      await update(
        request(`/api/houses/${id}`, "PUT", {
          version: 1,
          data: { ...emptyHouse, price: 1, cents: 1, coverPhotoId: id },
        }),
      )
    ).status,
  ).toBe(400);
  expect(state.updates).toHaveLength(0);
});

it("lets viewers read profiles but denies profile creation", async () => {
  state.role = "viewer";
  expect((await agentList(request("/api/agents"))).status).toBe(200);
  expect(
    (await createAgent(request("/api/agents", "POST", { name: "Raj" }))).status,
  ).toBe(403);
  expect(state.inserts).toHaveLength(0);
});
it("creates agent profiles with optional phone numbers and validates names", async () => {
  state.rows = [{ id, name: "Raj", phone: "" }];
  expect(
    (await createAgent(request("/api/agents", "POST", { name: " Raj " })))
      .status,
  ).toBe(201);
  expect(state.inserts[0]).toHaveProperty("name", "Raj");
  expect(state.inserts[0]).toHaveProperty("phone", "");
  expect(
    (await createAgent(request("/api/agents", "POST", { name: "" }))).status,
  ).toBe(400);
});
it("rejects houses referring to an unknown agent", async () => {
  expect(
    (
      await create(
        request("/api/houses", "POST", {
          ...emptyHouse,
          price: 1,
          cents: 1,
          agentId: id,
        }),
      )
    ).status,
  ).toBe(400);
  expect(state.inserts).toHaveLength(0);
});
