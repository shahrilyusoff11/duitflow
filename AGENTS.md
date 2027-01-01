<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# DuitFlow repository instructions

Read `DUITFLOW_CODEX_SPEC.md`, `docs/DECISIONS.md`, and `docs/STATUS.md` first.

## Current scope and approval gates

- On 28 December 2026 the owner requested one GitHub Super Admin, system
  monitoring and controls, including three Telegram AI access modes.
  Local only. No release, live database migration or provider changes for
  this feature. See docs/STATUS.md and docs/DECISIONS.md.
- Phase 1 is complete: live OAuth/Neon checks and GitHub CI passed on commit
  108874011e8af3f8fe733297b650ef3ee20749ba (run 43630396318). The owner requested
  Phase 2 web finance on 15 November 2026; its implementation and local evidence
  are recorded in docs/STATUS.md. The owner requested Phase 3 Telegram on
  15 November 2026; its local implementation/evidence is in docs/STATUS.md.
  The owner requested Phase 4 free-tier AI implementation on 15 November 2026.
  Its implementation/evidence is in docs/STATUS.md. The owner requested Phase 5
  polish/demo/deployment on 15 November 2026 and approved Vercel/provider setup
  and publishing. Phase 5 is complete: hosted checks and GitHub CI pass, and the
  owner confirmed real production OAuth, web CRUD, Telegram linking/approval,
  replay protection and sign-out/re-login. Do not request the same setup approval
  again. Phase 5 shipped with deterministic parsing.
  The owner approved the recurring bills feature after Phase 5. Keep the other
  Stretch features gated. On 25 December 2026 the owner requested debts,
  split bills, web savings goals, salary planning, annual reports, projects
  and tags, and CSV import/export. The owner subsequently approved manual
  Multi-Wallet with a per-user ON/OFF switch in Settings. Default it to OFF,
  preserve existing associations and keep bank access and actual transfers
  out of scope.
  See docs/DEPLOYMENT.md for the release workflow.
  The checkout is linked to Vercel Hobby `sy-74fc/duitflow`; the public origin is
  https://duitflow-lyart.vercel.app. See docs/VERCEL_SETUP.md and docs/STATUS.md for
  exact release evidence. Preserve Production-only secret scopes and `.vercelignore`.
  On 18 November 2026 the owner approved DeepSeek Flash configuration,
  metered API usage, and activation of the integration. Use the owner's
  existing API account. This approval covers inference on the existing balance.
  Top-ups, payment methods and other paid services remain outside scope.
  See docs/AI_SETUP.md.
  The owner approved Better Auth + GitHub-only OAuth +
  PostgreSQL database sessions in chat on 15 November 2026. Implement this scope
  without asking for the same approval again. See `docs/AUTH_PROPOSAL.md`.
- Neon setup via CLI is explicitly authorized: org-withered-mountain-16883150,
  project solitary-hill-74765097, branch production. The database is configured
  and migrated. Keep the owner's existing neon.ts and other agent configuration.
- GitHub OAuth credentials are configured locally; real sign-in, sign-out,
  protected-page redirect and re-login were verified on 15 November 2026. Never
  print credentials, impersonate another user, or bypass real sessions.
- Production OAuth reuses the approved credentials and auth encryption secret;
  the owner added the production callback without removing localhost. Telegram
  is configured locally and in Vercel Production, with a secret-protected webhook.
  Never expose those values or copy production secrets into previews/tests.
- Do not start Phase 2 until all Phase 1 acceptance checks pass, including real
  OAuth sign-in, scoped server session checks, and PostgreSQL migration checks.
- Ask before account/API-key dependencies or dashboard actions. Never provision
  resources, accept billing terms, or enable paid services without authorization.
- Keep README and the acceptance checklist honest and current.

## Commands

Use npm and Node 24 LTS (Node 26 is supported for local development).

| Task | Command |
| --- | --- |
| Install | `npm ci` |
| Develop | `npm run dev` |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Unit + migration tests | `npm test` |
| Production build | `npm run build` |
| Start production | `npm start` |
| Try the build on localhost with a disposable database and no Telegram or AI | `npm run start:local` |
| Browser tests | `npx playwright install chromium`, then `npm run test:e2e` after build |
| Generate Prisma | `npm run db:generate` |
| Validate schema | `npm run db:validate` |
| Draft migration | `npm run db:migrate -- --name descriptive_name` |
| Apply reviewed migrations | `npm run db:deploy` |
| Migration status | `npm run db:status` |
| Initialize ignored env/secret | `npm run setup:init` |
| Check env format (no values printed) | `npm run setup:check` |
| Read-only DB preflight | `npm run db:preflight` |
| Real Neon round-trip (synthetic data, always rolled back) | `npm run verify:neon` |
| Running app/browser/database check | `npm run verify:app` |

`db:migrate` creates SQL for review; it requires a disposable development DB and
may require a shadow DB. Never accept a reset against a database with real data.
Use `db:deploy` to apply reviewed SQL. Prisma 7.10 uses `prisma7.config.ts`, with
`DATABASE_URL_UNPOOLED` (preferred) or `DIRECT_URL` for CLI migrations and pooled
`DATABASE_URL` for the application. No database URL
is required for lint, tests, typecheck, generate, or build.

## Folder conventions

- `src/app/`: App Router pages, layouts and route handlers. UI defaults to en-MY and respects an explicit ms-MY preference.
- `src/lib/i18n/`: Malay and English messages. Read the web language from the
  browser cookie and the Telegram language from the linked chat. Localise
  display labels only. Preserve stored user text, category IDs and amounts.
- `src/lib/config/`: validation that does not log values or secrets.
- `src/lib/admin/`: administrative operations and fixed event codes only.
  Derive the actor from a live session and match the single numeric
  `SYSTEM_ADMIN_GITHUB_ID` against the linked GitHub account on the server.
  The narrow exception for account administration permits metadata, suspension,
  session revocation, proposal invalidation and operational counts. Never
  grant cross-user finance or chat access. No client role assignment.
- `src/lib/db/`: server-only low-level connection; import only in auth or DAL.
- `src/lib/finance/`: scoped finance DAL, money/date validation and aggregates.
- `src/lib/telegram/`: private-chat validation, deterministic parser, scoped
  connection-based DAL, atomic approvals, update leases and bounded transport.
- `src/lib/ai/`: fixed DeepSeek Flash adapter, strict untrusted output validation,
  minimal payload, consent DAL, query rendering and deterministic fallback.
  `AI_PROVIDER` defaults to deterministic. DeepSeek requires a server-only API
  key and DeepSeek-specific user consent.
- `src/generated/prisma/`: generated, ignored; regenerate instead of editing.
- `prisma/migrations/`: reviewed, append-only SQL. Preserve raw CHECK constraints
  and the pending-action partial index when drafting future migrations.
- `tests/unit/`, `tests/integration/`, `tests/e2e/`: synthetic data only.
- `docs/`: decisions, approvals, evidence, and remaining work.

## Data, money and date rules

- Every user-owned data-access function requires `userId`. Every browser action,
  page, handler and DAL entry verifies the real session itself; a layout or proxy
  check alone is insufficient. Telegram webhooks verify their secret before
  parsing, derive identity from the private-chat sender, and every scoped bot DAL
  entry rechecks the live connection under a user row lock. Never fabricate a web
  session for Telegram or weaken the web finance DAL's session checks.
- Scope all reads, updates and deletes by the authenticated user's ID. Never
  trust a user ID from a browser, Telegram payload, or model output.
- The reviewed User INSERT trigger seeds defaults in the signup transaction.
  Preserve it; do not replace it with an after-commit hook.
  The DB also enforces category ownership and matching type via composite keys.
- Store positive money in DECIMAL(12,2). Parse strings, use decimal arithmetic on
  the server, serialize as strings. Never use float arithmetic or parseFloat.
- `occurredOn` is a Malaysian local calendar DATE, not an instant. Resolve
  relative dates on the server in Asia/Kuala_Lumpur. Query month ranges as
  [first day, first day of next month). Audit timestamps use UTC TIMESTAMPTZ.
- Telegram proposals require atomic, explicit approval. AI is untrusted input;
  it never authorizes writes or supplies user IDs, SQL, or financial totals.
- Retry the same Telegram message with its stable pending-action UUID. Retain
  action tombstones for the update dedupe window. DONE replays return 200; active
  leases return retryable 503 so a killed invocation cannot lose its retry.

## Do not

- No paid plans, payment methods, purchases, real transfers, or banking credentials.
  Metered DeepSeek Flash inference on the existing API balance is approved.
- No Redis, separate backend service, message broker, or required Docker runtime.
- No password login, auth bypass, demo write access, or fake successful handlers.
- No secrets or raw financial messages in logs, fixtures, commits, or screenshots.
- Browser fixtures explicitly override DATABASE_URL_UNPOOLED as well as
  DATABASE_URL and DIRECT_URL. Never let automated fixture migrations use .env's
  production credentials. Run live Neon checks only when explicitly authorized.
- No runtime SQL from AI/parser output, live AI calls in CI, or AI without user opt-in.
- Use the reviewed `deepseek-flash` model ID. On failure, use the local parser.
  Five-second AI deadline. Check the Telegram AI mode and individual consent
  while reserving Postgres quota before dispatch and recheck before reply.
  Default to SUPER_ADMIN_ONLY. Match the linked owner's GitHub provider ID.
  OFF excludes everyone. ALL_USERS still requires per-user opt-in.
- No Stretch features or empty placeholder navigation before Core passes.
- The public /demo is an immutable synthetic snapshot, separate from user data.
  Never turn it into a session bypass, add write controls, or enable Telegram/AI.
- No cross-user caching of authenticated results. Shared finance caches are off.

Run lint, typecheck, unit/integration tests and build at each phase boundary;
report actual results. Run meaningful browser tests for the implemented flows.
