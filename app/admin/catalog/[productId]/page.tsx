import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS, hasAdminPermission } from "@/lib/admin/auth/permissions";
import { adminCatalogRepository } from "@/lib/admin/catalog/repository";
import { getProductActivationReadiness } from "@/lib/admin/catalog/commands";
import { getProductProductionMethodsAdmin } from "@/lib/production-methods/admin";
import { AdminShellNav } from "@/components/admin/AdminShellNav";
import { AdminWorkspaceNav } from "@/components/admin/AdminWorkspaceNav";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { CatalogLifecycleActions } from "@/components/admin/CatalogLifecycleActions";
import { VariantLifecycleAction } from "@/components/admin/VariantLifecycleAction";

export const dynamic = "force-dynamic";

export default async function CatalogDetailPage({ params }: { params: Promise<{ productId: string }> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_READ);
  const { productId } = await params;
  const product = await adminCatalogRepository.detail(productId).catch(() => null);
  const assignments = await getProductProductionMethodsAdmin(productId).catch(() => null);
  const readiness = await getProductActivationReadiness(prisma, productId).catch(() => null);
  if (!product || !assignments || !readiness) notFound();

  const navGroups = [
    {
      label: "Core",
      items: [
        { href: "/admin", label: "Dashboard", permission: hasAdminPermission(principal, ADMIN_PERMISSIONS.DASHBOARD_READ) },
        { href: "/admin/catalog", label: "Catalog", permission: hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_READ) },
      ],
    },
    {
      label: "Operations",
      items: [
        { href: "/admin/orders", label: "Orders", permission: hasAdminPermission(principal, ADMIN_PERMISSIONS.ORDERS_READ) },
        { href: "/admin/inventory", label: "Inventory", permission: hasAdminPermission(principal, ADMIN_PERMISSIONS.INVENTORY_READ) },
        { href: "/admin/purchasing/receipts", label: "Purchasing", permission: hasAdminPermission(principal, ADMIN_PERMISSIONS.PURCHASING_READ) },
      ],
    },
    {
      label: "Production",
      items: [
        { href: "/admin/production-methods", label: "Production Methods", permission: hasAdminPermission(principal, ADMIN_PERMISSIONS.PRODUCTION_METHODS_READ) },
        { href: "/admin/customization/templates", label: "Customization Templates", permission: hasAdminPermission(principal, ADMIN_PERMISSIONS.CUSTOMIZATION_READ) },
        { href: "/admin/customization/assignments", label: "Customization Assignments", permission: hasAdminPermission(principal, ADMIN_PERMISSIONS.CUSTOMIZATION_READ) },
      ],
    },
  ];

  const variantCount = product.variants.length;
  const imageCount = product.images.length;
  const assignedMethodCount = assignments.assigned.length;
  const overrideCount = product.variants.filter((variant) => variant.templateOverride).length;
  const inventoryVariants = product.variants.filter((variant) => variant.inventory !== null).length;
  const lowStockCount = product.variants.filter((variant) => variant.inventory !== null && variant.inventory <= 10).length;
  const primaryImage = product.images.find((image) => image.role === "CARD" || image.role === "FRONT") ?? product.images[0] ?? null;
  const lifecycleAction = product.status === "DRAFT" ? (readiness.ready ? "activate" : null) : product.status === "ACTIVE" ? "archive" : "restore";
  const lifecyclePermission = lifecycleAction === "activate" ? ADMIN_PERMISSIONS.CATALOG_ACTIVATE : lifecycleAction === "archive" ? ADMIN_PERMISSIONS.CATALOG_ARCHIVE : ADMIN_PERMISSIONS.CATALOG_RESTORE;

  return (
    <div className="shell page-wrap">
      <AdminShellNav groups={navGroups} />
      <AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/catalog", label: "Catalog" }, { label: product.name }]} />
      <AdminPageHeader
        eyebrow="Catalog"
        title={product.name}
        description={`${product.slug} · ${product.status} · ${product.productFamily}`}
        actions={<Link className="button" href={`/admin/catalog/${product.id}/edit`}>Edit Product</Link>}
      />
      <AdminWorkspaceNav productId={product.id} />

      <section className="admin-detail-section">
        <h2>Overview</h2>
        <p>{product.description}</p>
        <div className="admin-summary-grid">
          <div><span>Category</span><strong>{product.category}</strong></div>
          <div><span>Family</span><strong>{product.productFamily}</strong></div>
          <div><span>Status</span><strong>{product.status}</strong></div>
          <div><span>Handle</span><strong>{product.slug}</strong></div>
          <div><span>Customizable</span><strong>{product.customizable ? "Yes" : "No"}</strong></div>
          <div><span>Shipping</span><strong>{product.shippingClass}</strong></div>
          <div><span>Tax</span><strong>{product.taxClass}</strong></div>
          <div><span>Variants</span><strong>{variantCount}</strong></div>
          <div><span>Images</span><strong>{imageCount}</strong></div>
          <div><span>Production methods</span><strong>{assignedMethodCount}</strong></div>
          <div><span>Template overrides</span><strong>{overrideCount}</strong></div>
          <div><span>Low stock variants</span><strong>{lowStockCount}</strong></div>
          <div><span>Inventory-linked variants</span><strong>{inventoryVariants}</strong></div>
        </div>
        <p>Created {new Date(product.createdAt).toLocaleString()} · Updated {new Date(product.updatedAt).toLocaleString()}</p>
      </section>

      <section className="admin-detail-section">
        <div className="admin-section-heading">
          <h2>Lifecycle</h2>
          {lifecycleAction && hasAdminPermission(principal, lifecyclePermission) ? (
            <CatalogLifecycleActions productId={product.id} expectedVersion={product.version} csrfToken={principal.csrfToken} action={lifecycleAction} />
          ) : null}
        </div>
        {product.status === "DRAFT" ? (
          <>
            <p>{readiness.ready ? "This product can be activated now." : "This product is not ready for activation yet."}</p>
            {readiness.blockers.length ? <ul>{readiness.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul> : null}
          </>
        ) : product.status === "ACTIVE" ? (
          <p>This product is live and can be archived when needed.</p>
        ) : (
          <p>This product is archived and can be restored to draft for further work.</p>
        )}
      </section>

      <section className="admin-detail-section">
        <div className="admin-section-heading">
          <h2>Variants</h2>
          {hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_VARIANTS_CREATE) ? (
            <Link className="button button-light" href={`/admin/catalog/${product.id}/variants/new`}>Add Variant</Link>
          ) : null}
        </div>
        {variantCount ? (
          <div className="admin-table-wrap">
            <table className="admin-orders-table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Status</th>
                  <th>Color</th>
                  <th>Size</th>
                  <th>Price</th>
                  <th>Version</th>
                  <th>Inventory</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {product.variants.map((v) => (
                  <tr key={v.id}>
                    <td>{v.sku}</td>
                    <td>{v.status}</td>
                    <td>{v.color}</td>
                    <td>{v.size}</td>
                    <td>${(v.priceCents / 100).toFixed(2)}</td>
                    <td>{v.version}</td>
                    <td>{v.inventory === null ? "—" : <span>{v.inventory}{v.inventory <= 10 ? " · Low" : ""}</span>}</td>
                    <td>
                      <div className="admin-inline-actions">
                        {(v.status === "DRAFT" || v.status === "DISCONTINUED") && hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_VARIANTS_ACTIVATE) ? (
                          <VariantLifecycleAction productId={product.id} variantId={v.id} expectedVersion={v.version} csrfToken={principal.csrfToken} action="activate" />
                        ) : null}
                        {v.status === "ACTIVE" && hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_VARIANTS_DEACTIVATE) ? (
                          <VariantLifecycleAction productId={product.id} variantId={v.id} expectedVersion={v.version} csrfToken={principal.csrfToken} action="deactivate" />
                        ) : null}
                        {hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_VARIANTS_UPDATE) ? (
                          <Link href={`/admin/catalog/${product.id}/variants/${v.id}/edit`}>Edit</Link>
                        ) : null}
                        <Link href={`/admin/inventory/${v.id}`}>{v.inventory === null ? "Initialize Inventory" : "View Inventory"}</Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-empty-state">
            <p className="admin-empty">No variants yet.</p>
            {hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_VARIANTS_CREATE) ? (
              <Link className="button" href={`/admin/catalog/${product.id}/variants/new`}>Add Variant</Link>
            ) : null}
          </div>
        )}
      </section>

      <section className="admin-detail-section">
        <div className="admin-section-heading">
          <h2>Images</h2>
          {hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_IMAGES_UPDATE) ? (
            <Link className="button button-light" href={`/admin/catalog/${product.id}/images`}>Manage Images</Link>
          ) : null}
        </div>
        {imageCount ? (
          <div className="admin-product-summary-media">
            <div className="admin-product-summary-thumb">
              {primaryImage ? <Image src={primaryImage.url} alt={primaryImage.altText || `${product.name} primary image`} width={140} height={140} unoptimized /> : null}
            </div>
            <div>
              <p>{imageCount} image{imageCount === 1 ? "" : "s"} assigned.</p>
              <p>Primary image: {primaryImage ? primaryImage.role : "Not set"}</p>
            </div>
          </div>
        ) : (
          <div className="admin-empty-state">
            <p className="admin-empty">No product images yet.</p>
            {hasAdminPermission(principal, ADMIN_PERMISSIONS.CATALOG_IMAGES_UPDATE) ? (
              <Link className="button" href={`/admin/catalog/${product.id}/images`}>Manage Images</Link>
            ) : null}
          </div>
        )}
      </section>

      <section className="admin-detail-section">
        <div className="admin-section-heading">
          <h2>Production</h2>
          {hasAdminPermission(principal, ADMIN_PERMISSIONS.PRODUCTION_METHODS_ASSIGN) ? (
            <Link className="button button-light" href={`/admin/catalog/${product.id}/production-methods`}>Manage Production Methods</Link>
          ) : null}
        </div>
        {assignedMethodCount ? (
          <ul>{assignments.assigned.map((method) => <li key={method.id}>{method.name} ({method.code})</li>)}</ul>
        ) : (
          <div className="admin-empty-state">
            <p className="admin-empty">No production methods assigned.</p>
            {hasAdminPermission(principal, ADMIN_PERMISSIONS.PRODUCTION_METHODS_ASSIGN) ? (
              <Link className="button" href={`/admin/catalog/${product.id}/production-methods`}>Manage Production Methods</Link>
            ) : null}
          </div>
        )}
      </section>

      <section className="admin-detail-section">
        <div className="admin-section-heading">
          <h2>Customization</h2>
          {hasAdminPermission(principal, ADMIN_PERMISSIONS.CUSTOMIZATION_READ) ? (
            <Link className="button button-light" href={`/admin/customization/assignments?productId=${product.id}`}>Manage Customization</Link>
          ) : null}
        </div>
        <div className="admin-summary-grid">
          <div><span>Eligible</span><strong>{product.customizable ? "Yes" : "No"}</strong></div>
          <div><span>Default template</span><strong>{product.defaultTemplate ? `${product.defaultTemplate.displayName} v${product.defaultTemplate.version}` : "None"}</strong></div>
          <div><span>Variant overrides</span><strong>{overrideCount}</strong></div>
          <div><span>Effective state</span><strong>{product.defaultTemplate ? "Template assigned" : "Using defaults"}</strong></div>
        </div>
        {!product.defaultTemplate ? (
          <div className="admin-empty-state">
            <p className="admin-empty">No customization template assigned.</p>
            {hasAdminPermission(principal, ADMIN_PERMISSIONS.CUSTOMIZATION_READ) ? (
              <Link className="button" href={`/admin/customization/assignments?productId=${product.id}`}>Manage Customization</Link>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="admin-detail-section">
        <div className="admin-section-heading">
          <h2>Inventory</h2>
          <Link className="button button-light" href="/admin/inventory">Inventory</Link>
        </div>
        {inventoryVariants ? (
          <div className="admin-table-wrap">
            <table className="admin-orders-table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Quantity</th>
                  <th>Low stock</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {product.variants.map((variant) => (
                  <tr key={variant.id}>
                    <td>{variant.sku}</td>
                    <td>{variant.inventory === null ? "Not initialized" : variant.inventory}</td>
                    <td>{variant.inventory === null ? "—" : variant.inventory <= 10 ? "LOW" : "OK"}</td>
                    <td>
                      <Link href={`/admin/inventory/${variant.id}`}>{variant.inventory === null ? "Initialize Inventory" : "View Inventory"}</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-empty-state">
            <p className="admin-empty">No inventory-linked variants yet.</p>
            <Link className="button" href="/admin/inventory">Inventory</Link>
          </div>
        )}
      </section>
    </div>
  );
}
