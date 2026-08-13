# Customizer Product Templates — Phase 1

Product customization is template-driven. A template version is identified by `templateKey + version`, uses millimeters for authoritative physical dimensions, and belongs to an explicit product family: apparel, printed packaging, banner, sticker, or DTF transfer.

Products may assign a default template; variants may override it. Resolution is variant override, then product default, otherwise customization is unavailable. Templates and print-area geometry are migration/seed-managed in V1. When a saved Design references a template version, application services treat that version as immutable; geometry changes require a new version.

Print areas are relational, stable server-controlled keys. They hold physical dimensions, normalized bounds, safe/bleed metadata, allowed layer types, optional output requirements, and future-safe customer mockup metadata. Private storage keys and production configuration are never part of client DTOs.

Canonical V1 designs remain untouched for historical orders. Canonical V2 designs contain a template identity/version, explicit product family, and arbitrary `surfaces` keyed by print area. A design may contain multiple print areas within one cart line. V2 validation rejects unknown or duplicate areas and mismatched product/template assignments. V2 still permits artwork only; text is reserved for a future phase.

No production dimensions or templates are seeded because approved physical dimensions have not been supplied. Required inputs before catalog rollout: physical product dimensions, per-area printable dimensions, safe/bleed geometry, decoration method, and approved mockup assets. Future Preview mode will composite approved mockups in 2D; future Stage B rendering will consume the immutable template/version and print area keys.
