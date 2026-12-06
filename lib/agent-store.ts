import { eq } from "drizzle-orm";
import { db } from "./db";
import { agents } from "./schema";
import { HttpError } from "./api";
export async function selectedAgent(id: string | null) {
  if (!id) return null;
  const [agent] = await db().select().from(agents).where(eq(agents.id, id));
  if (!agent)
    throw new HttpError(
      400,
      "Choose an existing agent or create a profile first.",
    );
  return agent;
}
