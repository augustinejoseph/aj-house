import { agentInput, lakhsToRupees, rupeesToLakhs } from "../lib/model";
import { describe, expect, it } from "vitest";
import { emptyHouse, houseInput, isMapsLink, label, money } from "../lib/model";
import { canEdit, normalizeEmail } from "../lib/roles";
import { youtubeId, orderedPhotos, type House } from "../lib/model";
const valid = { ...emptyHouse, price: 7500000, cents: 6.5 };
describe("house input", () => {
  it("accepts required fields alone and new construction with zero rooms", () => {
    const parsed = houseInput.parse({
      price: 1,
      age: 0,
      cents: 0.5,
      bedrooms: 0,
    });
    expect(parsed.predictedPrice).toBeNull();
    expect(parsed.attachedBathrooms).toBeNull();
  });
  it.each(["price", "age", "cents", "bedrooms"])("requires %s", (key) => {
    const input: Record<string, unknown> = { ...valid };
    delete input[key];
    expect(houseInput.safeParse(input).success).toBe(false);
  });
  it.each([
    { price: 0 },
    { price: -1 },
    { cents: 0 },
    { age: -1 },
    { age: 1.5 },
    { bedrooms: 0.5 },
    { bathrooms: -1 },
    { attachedBathrooms: 1.5 },
    { predictedPrice: Infinity },
    { visitDate: "2026-02-31" },
  ])("rejects invalid values %o", (patch) =>
    expect(houseInput.safeParse({ ...valid, ...patch }).success).toBe(false),
  );
  it("accepts optional counts and estimates", () =>
    expect(
      houseInput.parse({
        ...valid,
        predictedPrice: 7000000,
        bathrooms: 3,
        attachedBathrooms: 2,
        notes: "Water and road access checked",
      }).attachedBathrooms,
    ).toBe(2));
  it("only allows Maps HTTPS links", () => {
    expect(isMapsLink("https://maps.app.goo.gl/abc")).toBe(true);
    expect(isMapsLink("https://www.google.com/maps/place/test")).toBe(true);
    for (const url of [
      "javascript:alert(1)",
      "https://google.com.evil.com/maps",
      "http://maps.google.com",
      "https://example.com",
    ])
      expect(isMapsLink(url)).toBe(false);
  });
});
it("formats INR at lakh and crore boundaries", () => {
  expect(money(null)).toBe("—");
  expect(money(0)).toBe("₹0");
  expect(money(99999)).toBe("₹99,999");
  expect(money(7500000)).toBe("₹75 lakh");
  expect(money(12500000)).toBe("₹1.25 crore");
});
it("normalizes account emails and restricts editing to owner/editor", () => {
  expect(normalizeEmail(" FAMILY@GMAIL.COM ")).toBe("family@gmail.com");
  expect(canEdit("owner")).toBe(true);
  expect(canEdit("editor")).toBe(true);
  expect(canEdit("viewer")).toBe(false);
  expect(canEdit(null)).toBe(false);
});
it("has a stable fallback label", () =>
  expect(
    label({ id: "12345678-1234", data: valid } as Parameters<typeof label>[0]),
  ).toBe("House 12345678"));

it.each([
  "https://youtu.be/dQw4w9WgXcQ?t=2",
  "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  "https://youtube.com/shorts/dQw4w9WgXcQ",
  "https://m.youtube.com/live/dQw4w9WgXcQ",
])("recognizes YouTube link %s", (link) =>
  expect(youtubeId(link)).toBe("dQw4w9WgXcQ"),
);
it.each([
  "javascript:alert(1)",
  "https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ",
  "https://youtu.be/bad",
  "https://youtube.com/playlist?list=abc",
  "http://youtu.be/dQw4w9WgXcQ",
])("rejects invalid video link %s", (link) => {
  expect(youtubeId(link)).toBeNull();
  expect(houseInput.safeParse({ ...valid, youtubeLink: link }).success).toBe(
    false,
  );
});
it("puts the chosen cover first without losing other photos", () => {
  const photos = [{ id: "first" }, { id: "second" }];
  const house = { data: { ...valid, coverPhotoId: "second" }, photos } as House;
  expect(orderedPhotos(house).map((photo) => photo.id)).toEqual([
    "second",
    "first",
  ]);
  expect(
    orderedPhotos({
      ...house,
      data: { ...house.data, coverPhotoId: "removed" },
    }).map((photo) => photo.id),
  ).toEqual(["first", "second"]);
});

it("accepts named agent profiles with an optional phone number", () => {
  expect(agentInput.parse({ name: "  Raj  " })).toEqual({
    name: "Raj",
    phone: "",
  });
  expect(
    agentInput.parse({ name: "Raj", phone: "+91 98765 43210" }).phone,
  ).toBe("+91 98765 43210");
  expect(agentInput.safeParse({ name: "   " }).success).toBe(false);
});
it("converts lakh entry to rupees without changing existing stored prices", () => {
  expect(lakhsToRupees("75.5")).toBe(7550000);
  expect(lakhsToRupees("0.01")).toBe(1000);
  expect(rupeesToLakhs(7500000)).toBe("75");
  expect(rupeesToLakhs(null)).toBe("");
  expect(lakhsToRupees(rupeesToLakhs(7500123.45))).toBe(7500123.45);
});
