import { endpoint, json } from "@/lib/api";
export const GET = endpoint(async (_request, email, role) =>
  json({ email, role }),
);
