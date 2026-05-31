<!-- convex-ai-start -->
This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read `convex/_generated/ai/guidelines.md` first** for important guidelines on how to correctly use Convex APIs and patterns. The file contains rules that override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running `npx convex ai-files install`.
<!-- convex-ai-end -->

Follow [AGENTS.md](AGENTS.md) for npm installs, function comments, documentation split, and environment-variable rules.

## Documentation

- **[README.md](README.md)** — End users: install, run, configuration, features, common workflows. Update when behavior visible in the UI or setup changes.
- **[DEVELOPMENT.md](DEVELOPMENT.md)** — Developers and agents: monorepo layout, schema, APIs, migrations, env/debug reference, scraping/ranking internals. Update for code/architecture changes even if the UI is unchanged.

When adding features, update **both** only when both audiences are affected; otherwise update the minimum doc.

## Environment variables

- **User-definable:** Settings patterns + in-app hints; mention in README if it affects setup or usage.
- **Env-only (infrastructure):** README infrastructure section + Settings overview where applicable.
- **Full catalog:** [DEVELOPMENT.md](DEVELOPMENT.md#environment-variables).
