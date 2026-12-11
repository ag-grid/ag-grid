---
root: true
targets: ['*']
description: 'AG Grid project overview and development guidelines'
globs: ['**/*']
---

## Ambiguity and confidence

**NEVER guess:** This is the number one rule; if requirements, facts or details are ambiguous it is much better to admit this and ask for guidance (with context on why the ambiguity where possible) or do more research to ground things out, than to guess with a risk of being wrong.

## AI Agent Instructions

This file provides guidance to AI Agents when working with code in this repository.

### Quick Reference

- **Main branch:** `latest`
- **Install:** `npm run bootstrap`, never plain `yarn` / `yarn install`. The `ag-charts-*` dependencies are pinned to betas published only to `https://registry.ag-grid.com`, which `bootstrap` sets as `YARN_NPM_REGISTRY_SERVER` for the install; against the default public registry they 404. `bootstrap` also blocks third-party install scripts except those approved via `@lavamoat/allow-scripts`.
- **Worktrees:** `git worktree add` copy-on-write clones `node_modules`, `.nx` and the plugin builds from the main checkout through a `post-checkout` hook, in seconds on macOS, when `yarn.lock` matches. Claude Code's worktree support then finishes the setup. After a manual `git worktree add`, run `./external/ag-shared/scripts/setup-worktree/setup-worktree.sh` in the worktree instead of `npm run bootstrap`; it falls back to a full install when the clone didn't apply. Don't symlink `node_modules`. If imports fail to resolve after a clone, delete the worktree's `node_modules` and run `npm run bootstrap`.
- **Format:** `yarn nx format --sort-root-tsconfig-paths=false` (run before commits)
- **Pre-commit checks:** `./checks.sh` — the preferred gate: type-check + lint + spec type-check across every project in one parallel, cache-aware Nx run. Much faster than chaining separate `yarn nx build:types` / `yarn nx lint` calls.
- **Test:** `./behave.sh` (whole unit suite — package + behavioural — as one multi-project Vitest run). Single project: `./behave.sh --project <name>` (e.g. `ag-grid-community`, `behavioural`).
- **Benchmarks:** `./benches.sh` (behavioural benchmarks in headless Chromium).
- **E2E:** `./docs-e2e.sh` (Playwright against the docs site; the Nx target is `test:e2e`, not `e2e`). Real-browser grid specs with their own configuration: `./grid-e2e.sh` (`--all-browsers` for all three).
- **Build:** `yarn nx build <package>`; types only: `yarn nx build:types <package>`.
- **Dev server:** `yarn nx dev` (check if it is already running before trying to run it). The port is **not always 4610**: a worktree or second server sets its own `PORT` in `documentation/ag-grid-docs/.env.dev.local`. Run `npx tsx documentation/ag-grid-docs/scripts/dev-url.ts` for this checkout's URL (stdout) and whether it is serving (stderr), and use that URL, never a hard-coded port, for every localhost link, browser check or `--url`. `./docs-e2e.sh` resolves the same port itself.
- **NX daemon:** Always use `NX_DAEMON=false` for nx commands to avoid pipe hangs (set automatically via SessionStart hook)

Each script takes `--help`. Full flag reference lives in the guides below rather than here: test and E2E flags in the Testing Guide, benchmark and profiling flags in the Benchmarks Guide.

**Locally, never run `./checks.sh`, `./behave.sh`, `./benches.sh`, `./docs-e2e.sh` or `./grid-e2e.sh` in the foreground** (under `CI` or in a workflow, do the opposite: see below). They take minutes, and a foreground call blocks the whole session: the user cannot reach the agent, no other work proceeds, and the wait is dead time repeated at every gate. Start them with the agent harness's background mechanism, which delivers a completion event in a later turn, then keep working. **Never `sleep` to wait for one either** — that is the same block, wearing a different hat.

Nothing needs to be arranged to read the result afterwards: every local run captures itself and prints the log path as its first line (`tmp/_<name>-output/<id>/output.log`). Grep that file — while the run is going to abort early on the first failure, or after it for the verdict; `--bail 1` makes the run stop itself there instead, which is what you want in a fix-one-error-at-a-time loop. `./behave.sh` also writes Vitest's machine-readable `result.json` beside the log; the other scripts leave only the log, the command and a status file. **Never pipe a gate** (`| tail`, `| grep`): the pipeline exits with the filter's status, so a red run reads green, and a backgrounded run's completion event carries that `0`, so the failure never surfaces. Ask the script for less instead: `--quiet` (the usual choice: summary and failures; `./checks.sh` is quiet already), `--log-tail N`, `--log-grep RE`. **All of this is local-only, and so is the rule above.** Backgrounding exists to keep an interactive session reachable; a CI job or workflow has nobody to block, so run these in the foreground there and read the output directly. The scripts capture nothing under `CI` for the same reason.

### Content Locations

- **Plugin marketplace:** Shared skills, subagents, commands, and guides are delivered via Claude Code plugins from [`ag-grid/ag-dev-prompts`](https://github.com/ag-grid/ag-dev-prompts) — the set enabled under `enabledPlugins` in `.claude/settings.json`. Invoke with the plugin prefix, e.g. `/ag-eng:pr-review`, `/ag-core:recall`.
- **Local overrides:** `.rulesync/` tracks repo-specific content that layers on top of the plugins. See the allowlist in `.rulesync/.gitignore` for what's tracked.
- **Generated tool configs:** `./external/ag-shared/scripts/setup-prompts/setup-prompts.sh` (run at `yarn` time, safe to re-run by hand, no network needed) stages plugin content into `.rulesync/` and regenerates `.claude/`, `.cursor/`, `.codex/`, `.gemini/`, `.github/` and `AGENTS.md`. `CLAUDE.md` is a symlink to `AGENTS.md`, so it needs no separate edit. Never hand-edit any of those — change the matching `.rulesync/rules/*.md` and re-run that script.

---

### Must-Know Checklist

- **Yarn and Nx based repo:** Use Yarn for package management and Nx for build and test orchestration.
- **Main constraint:** Community and enterprise runtime bundles stay dependency-free beyond AG Grid code.
- **Default branch:** Target `latest`; follow release/JIRA naming conventions below for topic branches.
- **Build monitoring:** Check `node_modules/.cache/ag-watch-status.json` to monitor watch state (`yarn nx dev`) and build health — load the `/ag-eng:dev-server` skill for details.
- **Self-review before committing:** Re-read your changes as if reviewing someone else's PR and verify: each new function/class has a single clear responsibility; names are meaningful; no unnecessary complexity; no copy-pasted logic that should be extracted; new code follows the patterns of the surrounding codebase.
- **Formatting, typechecking and linting:** Run `yarn nx format --sort-root-tsconfig-paths=false` then `./checks.sh` from the repo root before proposing commits. Never chain separate `yarn nx build:types` / `yarn nx lint` invocations for the standard gate — each one re-pays Nx startup and forces the tasks to run serially.
- **Batch Nx work into one invocation:** Whenever more than one target or project is needed, use a single `nx run-many -t <targets> -p <projects> --parallel=<n>` instead of issuing commands one at a time. Every extra `yarn nx …` re-pays Nx startup and project-graph computation, and serialises tasks that Nx would otherwise run concurrently — this applies to builds and any other target, not just the pre-commit gate.
- **Baseline verification:** Expect to run `./behave.sh` (the merged unit suite) and `./docs-e2e.sh` after meaningful grid changes — **backgrounded, never in the foreground** (see the Quick Reference), and batched to the end of the change rather than repeated per edit.
- **Test verification patterns:** When writing or modifying tests, review similar tests to ensure consistent verification patterns (see the Testing Guide).
- **Context docs:** Load the `/technology-stack` skill for stack or architectural decisions before introducing new patterns.

### Tooling Health Check

On the **first response** of a conversation, verify that project skills are available by checking the system-reminder skill list. If **any** of the canary skills are missing, display a one-time warning before doing anything else. Do not repeat the warning on subsequent responses.

Skip this check in non-interactive runs (CI, GitHub Actions, automated PR reviews): nobody is there to act on the warning.

**Canary skills:** `example`, `dev-server`, `debug-trace`, `git-conventions`, `jira`. Claude Code loads them from the plugins with a prefix (`ag-product:example`, `ag-eng:dev-server`, `ag-eng:debug-trace`, `ag-eng:git-conventions`, `ag-product:jira`); either form counts as present.

**Warning to display (if any canary skill is missing):**

> **Agentic tooling is not initialised.** Expected skills (example, dev-server, debug-trace, git-conventions, jira) are missing or incomplete. Run `npm run bootstrap` from the repository root to set up AI tooling configuration, then restart your session. If you are in a worktree, ensure you ran `npm run bootstrap` in the worktree directory (not just the main checkout).

Continue assisting the user after displaying the warning.

### Specialized Guides

Glob-scoped rules load automatically when you touch matching files; the skills below are on-demand.

| Topic | Where |
| ----- | ----- |
| Testing strategies and Vitest patterns | `.rulesync/rules/testing.md` + `/testing` skill |
| Examples, validation, path mappings | `.rulesync/rules/examples.md` |
| Documentation pages | `.rulesync/rules/docs-pages.md` |
| Grid source conventions | `.rulesync/rules/grid-code-conventions.md` |
| Shared code quality practices | `code-quality` rule from the ag-dev-prompts plugins (staged into `.rulesync/rules/` by `yarn`, and by the PR Review and AI Workflow jobs; plain CI jobs skip the fetch) |
| Benchmarks | `.rulesync/rules/benchmarks.md` |
| Technology stack and constraints | `/technology-stack` skill |
| Dev server and build watch | `/ag-eng:dev-server` skill |
| JIRA tickets | `/ag-product:jira` skill |
| Git branches, commits, PRs | `/ag-eng:git-conventions` skill |

### Project Overview

AG Grid is a sophisticated TypeScript monorepo providing a high-performance data grid component with both community (MIT) and enterprise (commercial) versions. Built with Nx, it supports React, Angular, and Vue 3 frameworks.

**Key Constraint:** The main AG Grid libraries must have ZERO third-party runtime dependencies. Load the `/technology-stack` skill for the full set of architectural constraints.

### Repository Conventions

- The main branch of this repo is `latest`
- Release branch names are of the form `b33.0.0`
- JIRA-related branch should be named of the form `ag-12345/${kebabCaseChangeSummary}`
- **Language conventions:** UK/British English for documentation text, comments, and JSDocs; US English for API option names

### Architecture

#### Monorepo Structure

- **packages/ag-grid-community/**: MIT licensed version - core grid functionality
- **packages/ag-grid-enterprise/**: Commercial version with advanced features
- **packages/ag-grid-react/angular/vue3/**: Framework wrappers
- **community-modules/locale/**: Internationalization support
- **community-modules/styles/**: Grid styling and themes
- **documentation/ag-grid-docs/**: Astro documentation site
- **testing/**: E2E, behavioural (benchmarks included), accessibility, CSP and module-size tests
- **plugins/**: Nx plugins for code generation
- **external/**: Shared AG ecosystem code (ag-shared)

#### Build Dependencies

Core dependency chain: `ag-grid-community` → `ag-grid-enterprise` → framework wrappers

#### Key Patterns

- **Virtual DOM rendering**: High-performance custom rendering engine
- **Modular feature architecture**: Extensible grid features through module registration
- **Framework agnostic core**: Clean separation with framework-specific wrappers
- **Enterprise/community split**: Feature flagging through separate packages

### Development Workflow

**Behavioural tests are the primary test suite.** `testing/behavioural/` verifies grid behaviour as a black box; package unit tests are co-located in `packages/*/src`. `./behave.sh` runs both together as one multi-project Vitest run. The `behavioural` project runs **without per-file isolation**: each worker keeps one window and one module graph across its files, so a test must undo whatever global it patches (the Testing Guide says how). The Testing Guide covers layer choice, async waiting patterns, and snapshots.

**Not every change needs a test.** Add one for logic, state, events, interaction and API behaviour. Do not add one for styling-only changes (never assert exact pixel or CSS values), copy, refactors with existing coverage, or type-only changes. Say "No test added: <reason>" in your summary. The Testing Guide's "Does this change need a test?" section has the criteria.

**Bug fix or feature work:** update the implementation (typically `packages/ag-grid-*/src/`), sync dependent docs and examples, then run `./behave.sh` and `./checks.sh`. Docs and example workflows are covered by the docs-pages and examples rules, which load when you touch those trees.

### CI on a draft PR

Draft PRs skip CI. To run it without marking the PR ready, comment on the PR:

- `/ci` – full run (`nx run-many`)
- `/ci --affected` – `nx affected` only

Without the comment trigger, dispatch it yourself: `gh workflow run ci.yml -R ag-grid/ag-grid --ref <branch> -f nx_command=run-many`.

The result shows on the PR as the `CI (manual)` status, linked to the run, and in `gh pr checks`. When a PR based on `latest`, `next` or a `b*` branch is later marked ready, CI runs again and a failed `CI (manual)` is replaced by a passing one that says the PR run supersedes it. A manual run that finishes after the PR run stays red until the next push or mark-ready.

Limits:

- Your own branch only, never `latest` (the staging deploy gates on the ref alone, so it would deploy). `/ci` refuses forks, `ghabot-*` branches and PRs that aren't open drafts.
- `/ci` also runs PR Preview (and updates its PR comment) and the Module Size Comparison, as marking the PR ready does. They run only when the PR is open, from this repo and on the dispatched branch; otherwise the run warns and skips them. By hand, add `-f pr_number=<N>` to the `gh workflow run` above, and dispatch `module-size-comparison.yml` the same way (`gh workflow run module-size-comparison.yml -R ag-grid/ag-grid --ref <branch> -f pr_number=<N>`).
- CodeQL and the Codex review don't run. Comment `/pr-review` on the draft for the Codex review.
- `/ci` sets `nx_command` and `pr_number`, and `run_package_tests` defaults to off, so package tests don't run. A PR run doesn't run them either.
- The run tests the branch head, not the merge ref, so it can pass where the merge would fail.
- Marking the PR ready re-runs CI only for those bases. On any other base (a stacked PR, say) no PR run starts, so a red `CI (manual)` stays on that commit. A new commit starts without the status.

### Technical Requirements

- **Node.js**: Check `.nvmrc` for version
- **Package Manager**: Yarn
- **Build Target**: ES2020 (`tsconfig.base.json`); `lib` is ES2022. Runtime API availability follows the browser-support policy, not this target.
- **TypeScript**: `strict` is off in `tsconfig.base.json`, which enables individual checks (e.g. `strictNullChecks`, `noImplicitAny`) instead; see that file for the current set

### JIRA Tickets

Load the `/ag-product:jira` skill for ticket guidelines. When creating tickets for this repo, use component `Grid` instead of `Charts`.

### Documentation Resources

- AG Grid documentation: https://ag-grid.com/documentation/
