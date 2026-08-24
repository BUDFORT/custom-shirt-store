import NextAuth from "next-auth";
import Apple from "next-auth/providers/apple";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { authenticateCustomerCredentials } from "@/lib/customer-auth/login";
import { normalizeCustomerEmail } from "@/lib/customer-auth/password";
import { customerAuthSecret } from "@/lib/customer-auth/config";

export const { handlers, auth, signIn, signOut } = NextAuth((request) => {
  return {
    adapter: PrismaAdapter(prisma),
    secret: customerAuthSecret(),
    trustHost: true,
    session: { strategy: "jwt" },
    pages: { signIn: "/account/login" },
    providers: [
      Credentials({
        name: "Email and password",
        credentials: {
          email: { label: "Email", type: "email" },
          password: { label: "Password", type: "password" },
        },
        async authorize(credentials) {
          if (!credentials?.email || !credentials?.password) return null;
          const email = normalizeCustomerEmail(String(credentials.email));
          try {
            return await authenticateCustomerCredentials({ email, password: String(credentials.password) }, request ?? new Request("http://localhost"));
          } catch {
            return null;
          }
        },
      }),
      ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ? [Google({ clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET })] : []),
      ...(process.env.APPLE_CLIENT_ID && process.env.APPLE_CLIENT_SECRET ? [Apple({ clientId: process.env.APPLE_CLIENT_ID, clientSecret: process.env.APPLE_CLIENT_SECRET })] : []),
    ],
    callbacks: {
      async jwt({ token, user }) {
        if (user) {
          token.sub = user.id;
          token.email = user.email ?? token.email;
          token.name = user.name ?? token.name;
        }
        return token;
      },
      async session({ session, token }) {
        if (session.user) {
          session.user.id = token.sub ?? session.user.id ?? "";
          session.user.email = token.email ?? session.user.email;
          session.user.name = token.name ?? session.user.name;
        }
        return session;
      },
    },
    events: {
      async createUser({ user }) {
        if (!user.email) return;
        const email = normalizeCustomerEmail(user.email);
        const existingCustomer = await prisma.customer.findUnique({ where: { email } });
        const customer =
          existingCustomer ??
          (await prisma.customer.create({
            data: {
              email,
              firstName: user.name ?? null,
            },
          }));
        await prisma.user.update({
          where: { id: user.id },
          data: { customerId: customer.id },
        });
      },
    },
    debug: process.env.NODE_ENV !== "production",
    useSecureCookies: process.env.NODE_ENV === "production",
  };
});
