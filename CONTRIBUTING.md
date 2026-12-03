# Contributing to litevue

Thanks for taking the time to contribute. `litevue` is a fork of
[petite-vue](https://github.com/vuejs/petite-vue) — a lightweight subset of Vue for
progressive enhancement. This document covers how to get set up, what we expect in
a pull request, and how releases work.

## Scope

Before proposing a feature, it helps to know what `litevue` is trying to be:

- **Small.** The core is ~11kb<!-- size:dist/litevue.iife.js --> gzipped. Bundle size is a feature, not an
  afterthought — a change that grows it needs to earn the bytes.
- **Vue-aligned.** Syntax and semantics should match standard Vue wherever
  possible, so code can graduate to full Vue with minimal friction.
- **No build step required.** It has to keep working from a `<script>` tag.

Features that don't fit the core often fit the **plugin system**
(`app.use()` — see the [plugin docs](https://litevue.dev/plugins/)). That's
what it's there for, and a third-party plugin needs no permission from us.

## Getting set up

Requires Node 22.22.2 or later on the 22 line, 24.15 or later on the 24 line, or Node 26,
and [pnpm](https://pnpm.io). That floor is the toolchain's: jsdom 31 asks for
`^22.22.2 || ^24.15.0 || >=26.0.0`. CI runs on Node 26 and runs the unit tests on Node 22
as well. The published package supports Node 22 and later, which is what the `engines`
field describes.

The exact pnpm version, currently 12, is pinned in the `packageManager` field. pnpm 11
or later switches to it on its own. pnpm 10 cannot, because pnpm 12 is a native binary,
and it fails with `ENOEXEC`; upgrade it first ([installation](https://pnpm.io/installation)).
Node 25 and later no longer ship Corepack, so `corepack enable` is an option only on
Node 22 and 24.

```bash
git clone https://github.com/aevantec/litevue.git
cd litevue
pnpm install
```

`npm install` and `yarn` will not work here: the lockfile is pnpm's, and npm
crashes outright when it meets a pnpm-created `node_modules`
(`Cannot read properties of null (reading 'matches')`). If you hit that, use
`pnpm install`.

Common commands:

```bash
pnpm dev        # manual test pages at localhost:3000 (--port <n> if it is taken)
pnpm test       # vitest suite in jsdom (test/)
pnpm test:watch # vitest in watch mode
pnpm test:browser  # vitest suite in real Chromium (test/browser/)
pnpm coverage      # vitest with a coverage report for src/
pnpm build      # core, devtools and plugin bundles, production and development, + types
pnpm docs:dev   # documentation site at localhost:5173
pnpm format     # prettier
```

## Repository layout

| Path | What's in it |
| --- | --- |
| `src/` | Library source — core, directives, plugins, devtools |
| `test/` | Automated tests (vitest + jsdom) — run by `pnpm test` |
| `test/browser/` | Automated tests in real Chromium — run by `pnpm test:browser` |
| `playground/` | Manual HTML pages you open in a browser via `pnpm dev` |
| `docs/` | VitePress documentation site |
| `examples/` | Standalone usage examples, linked from the docs |
| `extension/` | Browser devtools extension |
| `scripts/` | Build and release tooling |
| `dev/` | The index page `pnpm dev` serves, listing every example and playground page |

**Automated tests go in `test/`.** Most run under jsdom, which is fast and
sufficient for reactivity, directives and the store.

**`test/browser/` is for behavior jsdom cannot model at all**: layout, focus,
CSS transitions, `IntersectionObserver` and `ResizeObserver`. jsdom reports a
`scrollHeight` of 0, never moves `document.activeElement` on its own, and has no
CSS engine, so tests covering those paths pass there while a browser fails. Four
shipped bugs were traced to that gap. These run in headless Chromium via
Playwright, in their own CI job.

Keep the split honest — a test belongs in `test/browser/` only if it needs a real
engine. The jsdom suite is an order of magnitude cheaper, and duplicating cases
into Chromium buys nothing.

`playground/` still holds hand-driven pages for what is judged by eye rather than
asserted: transition feel, the devtools panel. Nothing there runs in CI; see
[playground/README.md](playground/README.md).

## Making a change

1. Branch from `main-next` using a descriptive prefix: `feat/…`, `fix/…`,
   `docs/…`, `chore/…`. `main-next` is where work is integrated; `main` tracks
   what is released.
2. Write the code, and **add a test in `test/`**. Bug fixes should include a test
   that fails before your fix.
3. Update the docs in `docs/` in the same PR if you changed anything user-facing.
   A feature without documentation isn't finished.
4. Run the full check locally before pushing:

   ```bash
   pnpm prettier --check "**/*.{ts,mts,js,html,json}"
   pnpm tsc --noEmit
   pnpm lint
   pnpm test
   pnpm test:browser
   pnpm check:docs-versions
   pnpm build
   pnpm check:size
   pnpm check:bundles
   pnpm check:dist-runtime
   pnpm check:docs-sizes
   pnpm docs:build
   pnpm lint:package
   ```

   This is the list CI runs. The checks after `pnpm build` read what it wrote,
   so they come after it.
   `check:docs-sizes` compares the sizes the documentation states with the
   built bundles, and `check:docs-versions` checks that pinned versions in the
   documentation match `package.json`.
   `check:dist-runtime` runs the built bundles in jsdom — the test suite imports
   `src/`, and a change only the build makes is invisible to it.
   `docs:build` builds the documentation site, which fails on a dead internal
   link. `lint:package` runs publint and attw over a packed tarball, so every
   entry point stays resolvable from both ESM and CJS.

   `pnpm lint` runs [oxlint](https://oxc.rs/docs/guide/usage/linter). It covers
   the ground between prettier and `tsc` — dead code, unusable regex escapes, a
   variable a guard depends on that is never assigned — and finishes in about a
   second. Warnings fail the build, so fix them rather than leaving them.
   Rules live in `.oxlintrc.json`. It runs oxlint's default `correctness`
   category, with two rules deliberately off:

   - **`no-unused-expressions`** — `cond && doThing()` is the house idiom here,
     used throughout source and tests, and every occurrence is intentional.
   - **`unicorn/no-useless-spread`** — a false positive on *live* DOM
     collections. `walk.ts` and morph's `patchAttrs` iterate `el.attributes`
     while calling `removeAttribute`, so the spread is exactly what stops the
     iteration skipping entries. Following the rule's advice would introduce
     real bugs.

   The style categories were tried and rejected: they flag `__ctx`, `__leave`
   and `__LITE_VUE_DEVTOOLS__`, which are deliberate internal markers, and
   sequential `await`s in tests, which are ordering rather than an oversight.

   `pnpm test:browser` needs the Chromium build once per machine:
   `pnpm exec playwright install chromium`.

5. Open a pull request against `main-next` and fill in the template. Your branch
   must be up to date with `main-next` before it can merge.

Pull requests to `main-next` are **squash-merged**, so the PR title becomes the
single commit that lands there — it must follow the commit convention below.

Releases reach `main` through a promotion pull request from `main-next`, which is
merged with a **merge commit** rather than squashed, so the individual commits
survive for release-please to read. That PR is opened by a maintainer; you do not
need to raise one.

The only changes that go straight to `main` are urgent fixes to a released
version. Those still need to be brought back to `main-next` afterwards, so raise
one only when waiting for the next promotion is genuinely not an option.

## Comments

Comments explain **why**, not what — the code already says what it does. Keep
them short: one to three lines is the norm, and a block that runs past about six
is a sign the explanation has turned into a narrative.

Write the reason a decision was made, the constraint that forced it, or the
failure it prevents. Leave out the history of how it was discovered, the
alternatives that were rejected, and restatements of the line below.

```ts
// Skip effects stopped between queueing and flushing: `stop()` only
// clears tracking, so a queued runner would still fire one last write
// into markup that is meant to be inert.
if (stopped.has(job)) continue;
```

Two exceptions earn more room: a file header introducing a non-obvious module,
and a public API doc comment carrying usage examples. Both should still be
tight, and neither should recount how the code came to be that way.

## Commit convention

We use [Conventional Commits](https://www.conventionalcommits.org/). This isn't
bureaucracy: releases, version numbers, and `CHANGELOG.md` are generated from these
messages automatically.

```
<type>(<scope>): <subject>

<optional body>

<optional footer, e.g. BREAKING CHANGE: …>
```

**Types:**

| Type | Use for | Effect on the next release |
| --- | --- | --- |
| `feat` | A new user-facing capability | minor version bump (a patch while we're below 1.0.0) |
| `fix` | A bug fix | patch version bump |
| `perf` | A performance improvement | patch version bump |
| `refactor` | Internal change with no behavior change | none |
| `docs` | Documentation only | none |
| `test` | Tests only | none |
| `build`, `ci`, `chore` | Tooling, dependencies, config | none |
| `revert` | Reverts an earlier commit | listed under "Reverts" in the changelog |

Add `!` after the type/scope, or a `BREAKING CHANGE:` footer, for anything
incompatible — that triggers a major bump (a minor while we're below 1.0.0).

**Scopes:** `core`, `directives`, `events`, `devtools`, `plugins`, `store`,
`types`, `docs`, `extension`. The check also accepts `ci`, `build`, `deps` and
`deps-dev`, used by tooling and Dependabot, and `main`, which release-please
uses for its release PR.

**Examples:**

```
feat(plugins): add v-clipboard plugin
fix(events): clean up window listeners on unmount
docs(directives): document v-mask token syntax
feat(core)!: drop @vue:mounted alias in favor of @mounted
```

The PR title matters most: on a squash merge it's the only message that ends up in
history, and it's what determines the next version number once the release reaches
`main`. CI checks it and will
tell you what's wrong if it doesn't parse — subjects start with a lowercase letter,
and the scope, if you use one, comes from the list above.

## Reporting bugs

Open a [bug report](https://github.com/aevantec/litevue/issues/new/choose) and
include a **minimal reproduction** — a small HTML page, a
[StackBlitz](https://stackblitz.com), or a CodePen. Reports without one can't be
triaged and will be closed after 14 days of inactivity.

Questions and "how do I…" belong in
[Discussions](https://github.com/aevantec/litevue/discussions), not issues.

## Security

Do not open a public issue for a security vulnerability — see
[SECURITY.md](SECURITY.md) for private reporting, and for what does and doesn't
count as one.

## Releases

Releases are cut by the maintainers. Contributors never need to bump versions or
edit `CHANGELOG.md` — both are generated from the commit messages above, so a
well-formed commit is the whole of your part in it.

## License

By contributing, you agree that your contributions will be licensed under the
[MIT License](LICENSE).
