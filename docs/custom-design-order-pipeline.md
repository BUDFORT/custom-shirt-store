# Custom design order pipeline

`CUSTOM_DESIGNS=enabled` activates anonymous, signed design-session ownership. Development storage uses `DESIGN_STORAGE_DRIVER=local` and a private `.data/design-assets` root; it deliberately fails closed when `NODE_ENV=production`. Production requires a future S3/R2-compatible adapter before enablement.

Artwork is uploaded to quarantine, inspected by file signature, dimension-checked, and moved to private ready storage. SVG input uses a strict element/attribute allowlist; scripts, event attributes, styles, entities, DTDs, and external references are rejected. The browser receives only opaque asset and design IDs.

Saved designs are immutable identities. Changed configurations create different design hashes and IDs. Paid order items receive a versioned snapshot with normalized transforms and safe asset IDs/checksums—not storage keys or private URLs.

## Cart compatibility

Storage remains version 2. `designId` is optional and the parser accepts the original v2 shape unchanged, so existing blank carts continue to load. Customized entries persist only the opaque ID. Identity is `[variantId, designId ?? null]`; inventory is summed by `variantId` across blank and customized lines.

IndexedDB-only drafts are uploaded and saved on the first customized add. Missing local artwork fails closed; it is never converted to a blank item.

## Rollback

Set `CUSTOM_DESIGNS=disabled`. Blank commerce behavior remains available. Customized snapshots remain visible but cannot validate or silently downgrade. Pending asset cleanup by `expiresAt` remains an operational follow-up.
## Paid-order production artifacts

When `PRODUCTION_ARTIFACTS` is `shadow` or `required`, reconciliation creates immutable order-owned source-artifact claims from the exact paid design snapshot. Post-commit materialization copies and verifies those source bytes in private order-scoped storage. This is Stage A source preservation, not a rendered print-ready file; Stage B rendering remains future work. Blank order items continue to create no artifact claims.
