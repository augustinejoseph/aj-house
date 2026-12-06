import { z } from "zod";
const text = z.string().trim().max(10000).default("");
const optionalNumber = z
  .number()
  .finite()
  .nonnegative()
  .max(1e12)
  .nullable()
  .default(null);
export function isMapsLink(value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      (url.hostname === "maps.app.goo.gl" ||
        url.hostname === "maps.google.com" ||
        (url.hostname === "goo.gl" && url.pathname.startsWith("/maps")) ||
        ([
          "google.com",
          "www.google.com",
          "google.co.in",
          "www.google.co.in",
        ].includes(url.hostname) &&
          url.pathname.startsWith("/maps")))
    );
  } catch {
    return false;
  }
}
export function youtubeId(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    let id: string | null = null;
    if (url.hostname === "youtu.be") id = url.pathname.split("/")[1];
    else if (
      ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)
    ) {
      if (url.pathname === "/watch") id = url.searchParams.get("v");
      else if (/^\/(shorts|embed|live)\//.test(url.pathname))
        id = url.pathname.split("/")[2];
    }
    return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
export function orderedPhotos(house: House): Photo[] {
  const cover = house.photos.find(
    (photo) => photo.id === house.data.coverPhotoId,
  );
  return cover
    ? [cover, ...house.photos.filter((photo) => photo.id !== cover.id)]
    : house.photos;
}
export const houseInput = z.object({
  price: z.number().finite().positive().max(1e12),
  age: z.number().int().min(0).max(1000),
  cents: z.number().finite().positive().max(1e7),
  bedrooms: z.number().int().min(0).max(1000),
  title: text,
  description: text,
  address: text,
  contact: text,
  agentId: z.uuid().nullable().default(null),
  notes: text,
  coverPhotoId: z.uuid().nullable().default(null),
  youtubeLink: z
    .string()
    .trim()
    .max(2048)
    .refine(
      (value) => !value || youtubeId(value) !== null,
      "Use a valid YouTube video link",
    )
    .default(""),
  mapsLink: z
    .string()
    .trim()
    .max(2048)
    .refine(isMapsLink, "Use a Google Maps HTTPS shared pin link")
    .default(""),
  visitDate: z
    .string()
    .refine(
      (v) =>
        !v ||
        (/^\d{4}-\d{2}-\d{2}$/.test(v) &&
          !Number.isNaN(Date.parse(v)) &&
          new Date(v).toISOString().slice(0, 10) === v),
      "Invalid visit date",
    )
    .default(""),
  predictedPrice: optionalNumber,
  builtUp: optionalNumber,
  bathrooms: z.number().int().min(0).max(1000).nullable().default(null),
  attachedBathrooms: z.number().int().min(0).max(1000).nullable().default(null),
  status: z.enum(["visited", "shortlisted", "rejected"]).default("visited"),
  archived: z.boolean().default(false),
});
export const agentInput = z.object({
  name: z.string().trim().min(1, "Agent name is required").max(200),
  phone: z.string().trim().max(50).default(""),
});
export type Agent = z.infer<typeof agentInput> & { id: string };
export function lakhsToRupees(value: string) {
  return Math.round(Number(value) * 1e7) / 100;
}
export function rupeesToLakhs(value: number | null | undefined) {
  return value == null ? "" : String(value / 1e5);
}
export type HouseInput = z.infer<typeof houseInput>;
export type Photo = {
  id: string;
  houseId: string;
  ready: boolean;
  createdAt: string;
};
export type House = {
  id: string;
  data: HouseInput;
  version: number;
  updatedBy: string;
  updatedAt: string;
  createdAt: string;
  photos: Photo[];
  agent?: Agent | null;
};
export function label(house: House) {
  return house.data.title || `House ${house.id.slice(0, 8)}`;
}
export function money(value: number | null | undefined) {
  if (value == null) return "—";
  if (value >= 1e7)
    return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value / 1e7)} crore`;
  if (value >= 1e5)
    return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value / 1e5)} lakh`;
  return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value)}`;
}
export const emptyHouse: HouseInput = {
  price: 0,
  age: 0,
  cents: 0,
  bedrooms: 0,
  title: "",
  description: "",
  address: "",
  contact: "",
  agentId: null,
  notes: "",
  mapsLink: "",
  youtubeLink: "",
  coverPhotoId: null,
  visitDate: "",
  predictedPrice: null,
  builtUp: null,
  bathrooms: null,
  attachedBathrooms: null,
  status: "visited",
  archived: false,
};
