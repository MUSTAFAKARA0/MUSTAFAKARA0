<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Bu depo

- Başlangıç: [docs/YENI_YAZILIMCI.md](./docs/YENI_YAZILIMCI.md).
- Yeni veritabanı dosyası `supabase/pending/` altına, oradaki son dosyadan **büyük** numarayla yazılır (bugünün tarihi değil); ardından `npm run db:sema`. Yeni tablo, gereken rollerin yetkisini (`service_role` dahil) açık `grant` ile alır; varsayılan yetkiye güvenilmez.
