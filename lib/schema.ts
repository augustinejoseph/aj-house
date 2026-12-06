import {
  pgTable,
  uuid,
  jsonb,
  integer,
  timestamp,
  text,
  boolean,
  pgEnum,
} from "drizzle-orm/pg-core";
import type { HouseInput } from "./model";
export const houses = pgTable("houses", {
  id: uuid("id").primaryKey(),
  data: jsonb("data").$type<HouseInput>().notNull(),
  version: integer("version").notNull().default(1),
  updatedBy: text("updated_by").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const photos = pgTable("photos", {
  id: uuid("id").primaryKey(),
  houseId: uuid("house_id")
    .notNull()
    .references(() => houses.id),
  key: text("key").notNull().unique(),
  size: integer("size").notNull(),
  ready: boolean("ready").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const memberRole = pgEnum("member_role", ["viewer", "editor"]);
export const members = pgTable("members", {
  email: text("email").primaryKey(),
  role: memberRole("role").notNull(),
  grantedBy: text("granted_by").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const agents = pgTable("agents", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull().default(""),
});
