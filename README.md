# Skill Trail

Skill Trail is a small, private, family-only web app for recording and visualizing a child's reading and writing progress. The learning happens in ordinary books and notebooks; the adult records what happened, and the child can see progress over time. It is a record-and-visualize tool, not a practice app: it supplies no lessons, exercises, reading texts or marking.

The first version is for one adult and one child, used in a browser on a phone, tablet or desktop. The child-facing interface is available in Norwegian Bokmål (the default) and American English; the adult interface is English only. Skill Trail is independent of learn-and-play, with its own repository, data, accounts and cloud resources.

## Status

**definition/scaffold** — the product definition is accepted, the bootstrap documentation is in place, and the agent-first delivery workflow is established. The hosting spike passed once and was cleaned up; its retained source is historical evidence, not the application skeleton. Application code is not written yet: `api/` and `web/` are planned, and no production cloud resources exist. There are no application commands to run yet.

## How changes are delivered

Every change goes through a short-lived feature branch, a pull request, independent fresh-context review by separate subagents, and automatic resolution of review findings. DSH handles the Git/GitHub mechanics and squash-merges after required checks and review are clean; the user owns product decisions, scope changes and deployment. The repository is public, so no secrets, real child data or unnecessary personal data belong in commits, pull requests, issues or logs.

[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) is the full binding workflow. [AGENTS.md](AGENTS.md) is the short entry point for agents; the workflow is also recorded in [RUNBOOK.md](RUNBOOK.md) §3.4.

## Project documents

- [RUNBOOK.md](RUNBOOK.md) — the operator procedures and current next steps.
- [docs/PRODUCT.md](docs/PRODUCT.md) — the accepted first-version product definition: behaviour, rules, scope, non-goals, first slice and open decisions.
- [docs/WORKING-AGREEMENT.md](docs/WORKING-AGREEMENT.md) — working constraints, code ownership, how DSH is used and the optional Rust-familiarity approach.
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) — the delivery contract: branches, PRs, independent fresh-context review, automatic finding resolution, merge gates and CI expectations.
- [spikes/cloud-run-neon/RESULTS.md](spikes/cloud-run-neon/RESULTS.md) — what the disposable hosting spike proved, its raw evidence, limitations and cleanup. It used US regions and a different Google account; those are historical and must not be reused for production. Real child data must be hosted in Europe.
- [docs/LEARNING.md](docs/LEARNING.md) — an optional, empty note template for tools, crates and syntax encountered in the project.
- [AGENTS.md](AGENTS.md) — the project rules that guide DSH in this repository.
