import "./config/load-env.mjs";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { roleForEmail } from "./lib/access";
export const { handlers, auth } = NextAuth({
  providers: [Google],
  session: { strategy: "jwt" },
  cookies: {
    sessionToken: {
      name: "aj-house.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },
  callbacks: {
    async signIn({ profile, user }) {
      return (
        profile?.email_verified === true &&
        (await roleForEmail(user.email)) !== null
      );
    },
    session({ session }) {
      return session;
    },
  },
});
