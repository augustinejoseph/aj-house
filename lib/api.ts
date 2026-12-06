import { auth } from "../auth";
import { roleForEmail } from "./access";
import { canEdit, normalizeEmail, type AccessRole } from "./roles";
import { ZodError } from "zod";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
export async function family(request: Request, ownerOnly = false) {
  const session = await auth();
  const role = await roleForEmail(session?.user?.email);
  if (!role)
    throw new HttpError(401, "Please sign in with an approved family account.");
  if (ownerOnly && role !== "owner")
    throw new HttpError(403, "Only the owner can manage access.");
  if (!["GET", "HEAD"].includes(request.method)) {
    if (!canEdit(role)) throw new HttpError(403, "You have view-only access.");
    const expected = new URL(process.env.AUTH_URL || request.url).origin;
    if (request.headers.get("origin") !== expected)
      throw new HttpError(403, "Invalid request origin.");
  }
  return { email: normalizeEmail(session!.user!.email!), role };
}
export function endpoint(
  handler: (
    request: Request,
    email: string,
    role: AccessRole,
  ) => Promise<Response>,
  options: { ownerOnly?: boolean } = {},
) {
  return async (request: Request) => {
    try {
      const access = await family(request, options.ownerOnly);
      return await handler(request, access.email, access.role);
    } catch (error) {
      if (error instanceof HttpError)
        return json({ error: error.message }, error.status);
      if (error instanceof ZodError)
        return json(
          {
            error: error.issues
              .map((i) => `${i.path.join(".")}: ${i.message}`)
              .join("; "),
          },
          400,
        );
      if (error instanceof SyntaxError)
        return json({ error: "Invalid JSON" }, 400);
      console.error(
        "House request failed",
        error instanceof Error ? error.name : "UnknownError",
      );
      return json(
        { error: "The request failed. Check your connection and try again." },
        500,
      );
    }
  };
}
