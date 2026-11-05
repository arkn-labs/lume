---
name: verify-lume
description: Launch an isolated Tensor Jud (antes Lume; the K5 web app in apps/web) on its own database and port, check it in a real browser as the office user by the feature recipes, and capture proof (screenshots, read-only DB checks). Use to prove a change to a screen, form, route or office-scoped data works end to end, without touching the developer's `pnpm dev` or database.
---

# Verify Tensor Jud

Tensor Jud's user surface is the Next.js web app in `apps/web`: pt-BR, public pages at `/`, the signed-in app under `/app`. This skill runs a **separate** instance with a throwaway embedded PostgreSQL, fresh secrets, and `next dev` on a free port with build directory `.next-verify`. The developer's server on port 3000, their database on `127.0.0.1:55432` and `.next` are never touched. Separate workers (`pnpm worker`, judicial, notifications, integrations) are not started. Local Node may process uploaded TXT inline after the response; verify it with `vault-upload`. Court collection, queued recovery and push delivery need their own processors. Do not infer that all ingestion is unavailable or that every format works from the TXT result. Portal and charge PDFs are converted in the Next.js process by LibreOffice (`soffice` on PATH): checking the client portal needs Writer installed, not a worker.

Everything goes through one CLI, run from the repository root:

```sh
L="pnpm --silent --dir apps/web exec tsx ../../.agents/skills/verify-lume/scripts/lume-verify.mts"
$L help                 # commands, in the order you use them
$L <command> --help     # options, output shape and examples
```

Every command prints one JSON object on stdout: `{ "ok": true, ... }` or `{ "ok": false, "error": { "code", "message", "fix", "details"? } }`, with exit code 1 on failure. Follow `error.fix`. Progress lines go to stderr.

## Launch

`$L up` creates `<os.tmpdir()>/lume-verify-<runId>/` (`/tmp` on Linux and macOS, `%TEMP%` on Windows) and starts PostgreSQL on a free port. It runs `apps/web/scripts/setup.ts` (all migrations) with its own env file and starts `next dev --hostname 127.0.0.1 --port <free>`. Once `/sign-in` answers 200, it registers the verification account through the real `POST /api/auth/sign-up/email`, which provisions the office through Better Auth's hook. Ready means the command returns `instance` (`baseURL`, `account`, `evidenceDir`, `log`). The first compile takes about a minute, and `up` gives up after about 5. `$L up --dry-run` prints the run id, directories and ports without starting anything.

- Account: `verify@lume.test` / `VerificaLume!2026#segura`, owner of the personal office `Escritório de Verificação`. K5 offices have one user each, so do not build same-office multi-member scenarios.
- Every variable in `apps/web/.env*` (Exa, Google, Asaas…) is blanked for the instance, so external integrations are **off**. The platform starts without an AI connection. Real chat requires explicit setup through the admin API, as described in [CLIProxyAPI](features/cliproxyapi.md). A default check never requires a private AI key.
- One instance at a time. `up` returns `INSTANCE_ALREADY_RUNNING` while one is alive, and cleans up a dead one's leftovers before starting.
- Node: the instance runs on whichever `node` your shell resolves. Anything meeting `engines` (≥ 22.13) serves the app. `pnpm test` needs the CI version (24), so check `node -v` before reading unit-test failures as regressions.
- A detached supervisor owns PostgreSQL and `next dev`. Its log is `instance.log` at the `log` path `up` prints. `$L status` shows the registered instance without contacting it.

The browser and `BETTER_AUTH_URL` use `http://localhost:<port>`. Next.js normalizes loopback request URLs to that hostname, so this keeps the request URL and Origin equal for CSRF checks. The listener and PostgreSQL remain bound to `127.0.0.1`.

## Doctor

`$L doctor` is read-only. Run it before using the instance and whenever something looks off. It checks status `ready`, supervisor and `next dev` alive, ports other than 3000/55432, `/sign-in` leading to the access card on the landing, and the verification account linked to its office in the database. `ok: false` (code `UNHEALTHY`) means do not use the instance. Each failed check carries its own `fix`.

## Check

The repository has no browser test suite: the e2e suite was removed. A check is done by hand in a browser against the instance, following the feature's recipe.

For a system-wide pass, first read [coverage/README.md](coverage/README.md): the feature graph, stable check IDs, conditional prerequisites and known coverage gaps. Its source review is not a live pass.

Start from the map: `$L features` lists each feature's `id` and its recipe (`features/<id>.md`). Read [features/README.md](features/README.md) and the recipe before checking. "How to get to it (user POV)" is the path to follow; the "Driving it with e2e" sections and the `Test:` lines name the removed suite and are kept only as a record of what it covered. When a feature has several entry points, a proof that checks only one is incomplete.

Sign in at `baseURL` with the instance's account. A browser automation script (Playwright as a library, as in `apps/web/scripts/`) can drive the same path and take screenshots.

`$L sql "<query>" --params '<json array>'` runs one read-only query. Writes are rejected on purpose: create state through the UI.

## Evidence

Keep screenshots and notes of a session in `apps/web/.e2e/verify/<runId>/` (`evidenceDir`), which is git-ignored and survives `down`.

Proof standards:

- Exercise the real user path: UI controls and the same API calls the UI makes. Do not create the state you are proving with mocks, internal setters or direct DB writes. Mocks are acceptable only for external systems that production already isolates behind a boundary.
- Capture the action and the resulting state, with a screenshot before and after where a reviewer needs them.
- Verify side effects, not only the screen: read the row back with `sql`, scoped to the verification office, then reload the page to prove persistence.
- Cover the 390px mobile width for UI changes, as `apps/web/DESIGN.md` requires: no horizontal scroll, primary action reachable.
- When a page error matters, read the browser console and explain each entry.
- Report which entry points you checked and which you could not, with the reason, such as a worker or external key the instance lacks.

## Cleanup

`$L down` asks the supervisor to stop `next dev` (process tree) and PostgreSQL (`pg_ctl stop -m fast`). It kills only the PIDs recorded in the run's state, never processes by name. It then deletes `<os.tmpdir()>/lume-verify-<runId>/` (database, secrets, log) and `apps/web/.next-verify/dev/types`, and unregisters the run. Those generated types are included by `tsconfig.json`, and `next dev` can leave them half-written, which breaks `pnpm typecheck`; run `pnpm typecheck` after `down`, not while an instance is up. `down` returns `evidenceKept`, the directory that survives. `$L down --dry-run` lists what would be stopped, deleted and kept.

Run `down` after every session, including failed attempts. If it returns `STOP_INCOMPLETE`, stop the listed PIDs as its `fix` says.

## Helpers

| File | Role |
| --- | --- |
| `scripts/lume-verify.mts` | The CLI above: `up`, `doctor`, `features`, `sql`, `status`, `down`. |
| `features/` | The feature map: one recipe per user-facing feature, indexed in `features/README.md`. |

The CLI keeps the `.mts` extension because the skill folder has no `package.json`, and `.ts` would load as CommonJS without top-level await. It resolves `pg`, `embedded-postgres` and `next` from `apps/web`. This skill is mirrored at `.claude/skills/verify-lume/`; edit `.agents/skills/verify-lume/` and copy it over, keeping the two identical.
