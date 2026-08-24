import "server-only";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function getCurrentCustomer() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      customer: { select: { id: true, email: true, firstName: true, lastName: true } },
    },
  });
  if (!user?.customer) return null;
  return {
    id: user.customer.id,
    email: user.customer.email,
    name: user.name ?? user.customer.firstName ?? null,
    userId: user.id,
  };
}
