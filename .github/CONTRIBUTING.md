# Contributing to PESU OAuth2

Thank you for contributing to the unofficial PESU OAuth2 authorization server.

## Workflow

1. Clone this repository, with `--recurse-submodules` if you work with a coding agent. Forks are not accepted: CI fails a pull request from one.
2. Create a branch from the latest `main`: `(github-username)/feature-description`.
3. Make changes; keep commits focused and descriptive.
4. Bump `version` in `package.json` (`pnpm version patch`, `minor`, or `major`). CI enforces that every PR strictly advances the version beyond `origin/main`. Only the automatic updates of the agent skills are exempt.
5. Push your branch to this repository and open a pull request from it against **`main`** (not a `dev` branch).
6. Ensure CI passes (Typecheck, ESLint, Vitest, Next.js build on PRs).
7. Address review feedback.

Pushing a branch needs write access. To get it, ask a maintainer in the `#pesu-dev` channel on the [PESU Discord](https://discord.gg/eZ3uFs2) to add you to the developer team. Everyone pushes to the same repository, so push only to your own branches.

If your clone is of a fork, point it at this repository:

```bash
git remote set-url origin https://github.com/pesu-dev/oauth2.git
git fetch origin
```

## Development setup

### Prerequisites

- Node.js 22+
- [pnpm](https://pnpm.io/)
- Git

### Install

```bash
pnpm install
cp .env.example .env
.githooks/install.sh
```

### Run locally

```bash
pnpm dev
# App running at http://localhost:3000
```

### Tests and lint

```bash
pnpm lint          # Run ESLint
pnpm typecheck     # Typecheck with TypeScript
pnpm test:unit     # Run Vitest unit test suite
pnpm test:integration  # Run integration tests (requires Docker)
pnpm build         # Build standalone production container
```

## Coding agents

The instructions, skills, and roles for coding agents come from [pesu-dev/skills](https://github.com/pesu-dev/skills), a git submodule at `.agents/pesudev-skills`. If you cloned without `--recurse-submodules`, run `git submodule update --init`. Run it after a `git pull` that moves the submodule, too.

- Do not edit `AGENTS.md`, `.agents/`, or `.claude/` here. Open a pull request in pesu-dev/skills instead.
- A change there reaches this repository through a pull request that opens by itself and merges itself once CI passes ([`update_skills.yml`](workflows/update_skills.yml)).
- Do not edit `.github/agents/` by hand. `node scripts/sync_agents.mjs` generates it from the roles.
- You are responsible for what an agent writes for you. Read the diff and test it before you open the pull request.

## What to work on

Before implementing OIDC flows, MongoDB collections, or Render deploy wiring, read:

1. **Product + tech contract:** [docs/superpowers/specs/2026-09-03-oidc-authorization-server-design.md](../docs/superpowers/specs/2026-09-03-oidc-authorization-server-design.md) (approved MVP design)
2. **Implementation plan:** [docs/superpowers/plans/2026-09-09-nextjs-oauth2-migration.md](../docs/superpowers/plans/2026-09-09-nextjs-oauth2-migration.md)

[docs/plans/architecture.md](../docs/plans/architecture.md) is **historical** (ADR log). [docs/plans/technical.md](../docs/plans/technical.md) is an **outdated bootstrap** stub — prefer the design spec for locked technical choices.

**Do not commit secrets.** Use `.env` locally and GitHub environment secrets (`staging` / `prod`) in CI/CD.

## MongoDB Atlas access

OAuth2 uses the **same two Atlas clusters and X.509 CA as discord_bot** — **not SCRAM**. Database name is **`oauth2`** on both clusters.

| Work against | Set `APP_ENV` | Cluster |
| --- | --- | --- |
| Local / staging data | `local` or `staging` | `pesudev.andmjbp.mongodb.net` (discord_bot `dev`) |
| Production data | `prod` | `pesudev.nkzgere.mongodb.net` (discord_bot `prod`) |

1. Follow the certificate setup in [discord_bot CONTRIBUTING — MongoDB Atlas access](https://github.com/pesu-dev/discord_bot/blob/dev/.github/CONTRIBUTING.md#mongodb-atlas-access) (CSR, maintainer signing, combined `.pem`).
2. In `.env` (both optional — defaults apply when unset):

   ```env
   # APP_ENV=local
   # MONGO_X509_CERT_PATH="/absolute/path/to/scratch/client.pem"
   ```

3. Request a temporary Atlas grant from a maintainer (`/eng mongo access` on the **dev/staging** cluster for local work).

Never commit `.pem`, `.key`, or `.csr` files.

## Security

Report vulnerabilities per [SECURITY.md](SECURITY.md). Do not open public issues for security problems.

## Code style

- TypeScript 5+, strict type annotations, ESLint for linting
- Next.js 16+ App Router and React 19 conventions
- Unit tests via Vitest for new behavior

## License

By contributing, you agree that your contributions are licensed under the MIT License.
