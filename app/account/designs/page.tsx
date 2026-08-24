import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireCurrentCustomer } from "@/lib/customer-auth/require-current-customer";

export const metadata: Metadata = {
  title: "My Designs",
  description: "View your saved designs.",
};

type SavedDesignListItem = {
  id: string;
  title: string | null;
  savedAt: Date | null;
  updatedAt: Date;
  product: { name: string; slug: string };
  productVariant: { sku: string; color: string; size: string };
  previewImageKey: string | null;
};

const designClient = prisma.design as unknown as {
  findMany(input: {
    where: { customerId: string; savedAt: { not: null } };
    select: {
      id: true;
      title: true;
      savedAt: true;
      updatedAt: true;
      product: { select: { name: true; slug: true } };
      productVariant: { select: { sku: true; color: true; size: true } };
      previewImageKey: true;
    };
    orderBy: [{ savedAt: "desc" }, { updatedAt: "desc" }];
    take: number;
  }): Promise<SavedDesignListItem[]>;
};

export default async function MyDesignsPage() {
  const customer = await requireCurrentCustomer("/account/login?callbackUrl=%2Faccount%2Fdesigns");
  const designs = await designClient.findMany({
    where: { customerId: customer.id, savedAt: { not: null } },
    select: {
      id: true,
      title: true,
      savedAt: true,
      updatedAt: true,
      product: { select: { name: true, slug: true } },
      productVariant: { select: { sku: true, color: true, size: true } },
      previewImageKey: true,
    },
    orderBy: [{ savedAt: "desc" }, { updatedAt: "desc" }],
    take: 50,
  });

  return (
    <div className="shell page-wrap auth-page">
      <section className="auth-card">
        <p className="eyebrow">Customer account</p>
        <h1>My Designs</h1>
        <p>Saved designs are explicit customer library items. Guests cannot add to this list.</p>
        {designs.length ? (
          <div className="saved-design-list">
            {designs.map((design) => (
              <article key={design.id} className="saved-design-card">
                <div>
                  <h2>{design.title ?? design.product.name}</h2>
                  <p>{design.product.name} · {design.productVariant.color} / {design.productVariant.size} · SKU {design.productVariant.sku}</p>
                  <p>Saved {design.savedAt?.toLocaleDateString() ?? design.updatedAt.toLocaleDateString()}</p>
                </div>
                <Link className="button button-dark" href={`/customize/${design.product.slug}?savedDesignId=${encodeURIComponent(design.id)}`}>
                  Open Design
                </Link>
              </article>
            ))}
          </div>
        ) : (
          <p>No saved designs yet.</p>
        )}
        <div className="auth-actions">
          <Link className="button" href="/account">Back to account</Link>
          <Link className="button button-light" href="/products">Continue shopping</Link>
        </div>
      </section>
    </div>
  );
}
