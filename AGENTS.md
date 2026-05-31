<!-- convex-ai-start -->
This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read `convex/_generated/ai/guidelines.md` first** for important guidelines on how to correctly use Convex APIs and patterns. The file contains rules that override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running `npx convex ai-files install`.
<!-- convex-ai-end -->

Whenever you would like to add/install new npm packages, do not try to install them yourself, just add them to the package.json and remind me to run `npm install` at the end of your response.

Always be sure to include human readable documentation in the form of function comments. In edge cases, be sure to document those as well.

## Documentation

- **[README.md](README.md)** — End users: install, run, configuration, features, common workflows. Update when behavior visible in the UI or setup changes.
- **[DEVELOPMENT.md](DEVELOPMENT.md)** — Developers and agents: monorepo layout, schema, APIs, migrations, env/debug reference, scraping/ranking internals. Update for code/architecture changes even if the UI is unchanged.

When adding features, update **both** only when both audiences are affected; otherwise update the minimum doc.

Function comments remain the source of truth for non-obvious code behavior.

If you reference a plan in an agent that didn't create it, make sure to update the plan steps as you implement.

## Environment variables

Any time you want to add a new ENV variable, check whether it should be a user definable setting or not.

- **User-definable:** implement following established settings patterns in the code (`appSettingDefinitions.ts`, Settings UI hints); mention in README if it affects setup or usage.
- **Env-only (infrastructure):** document in README infrastructure section and on the Settings overview page where applicable.
- **Full key list, defaults, debug flags:** [DEVELOPMENT.md](DEVELOPMENT.md#environment-variables) (not README).
