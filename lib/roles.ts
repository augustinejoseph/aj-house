export const OWNER_EMAIL = "augustine.augustine4@gmail.com";
export type AccessRole = "owner" | "editor" | "viewer";
export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export const canEdit = (role: AccessRole | null) =>
  role === "owner" || role === "editor";
