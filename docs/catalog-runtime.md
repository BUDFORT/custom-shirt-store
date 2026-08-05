# Catalog runtime

PostgreSQL is the default and authoritative catalog source. `CATALOG_SOURCE` is server-only:

- unset, empty, or `prisma`: use PostgreSQL;
- `static`: use the temporary static rollback repository;
- any other value: fail configuration.

Database errors never activate static data automatically. Empty Prisma results are valid empty catalog states. Prisma records are mapped into plain catalog DTOs before reaching Client Components.

## Caching

- Homepage and product listing route output revalidate every 15 seconds.
- Product detail output revalidates every 10 seconds.
- Customizer preview output revalidates every 15 seconds.
- React `cache()` deduplicates matching repository calls during a render.
- There is no additional persistent query cache.
- This phase does not add authoritative cart or checkout validation.

## Rollback

Set `CATALOG_SOURCE="static"` in the server environment and restart or redeploy. Restore `CATALOG_SOURCE="prisma"` after the database path is verified. Static mode is nonauthoritative and intended only as a temporary catalog-display rollback while checkout remains unavailable.
