# Development

Why the repository's configuration and scripts are as they are, where they don't say. The
[README](../README.md#development) lists the tasks, and [release.md](release.md) gives the
workflows.

## Tools

`mise.toml` pins every tool the tasks run, and no task installs a missing one:
`task.run_auto_install` is off, and `mise run install` is the one task that reads the network.
The foundation and the icons are peers, which the repository's devDependencies install at their
tags, so `scripts/preflight.sh` looks for each in `node_modules` beside lit and marked.

Chrome for Testing publishes no checksums, so each chrome-headless-shell bump takes the sha256 and
size from the download by hand. mise caches a download by its checksum, so a version bumped without
its own sha256 installs the old build; preflight compares the installed browser's version with the
pin and fails, naming the sha256, when they differ. Through `scripts/preflight.sh`, each step of
the check and each task that runs a tool fails naming `mise run install` when a tool it needs is
missing.

## Tasks and their configuration

`mise-tasks/check` runs the step scripts in `scripts/check/` in turn (the linters, the source and
test type-checks, the build, then the steps that read `dist/`) and stops at the first that fails.
Under `MISE_ENV=agent`, which the Claude settings set, `mise.agent.toml` adds a `check:<step>` task
in `.agent/mise-tasks/check/` for each step script, so an agent runs one step alone; a step that
reads `dist/` depends on `build`.

The comments step reads the TS, JS, CSS, shell, and TOML files `git ls-files` lists, so `dist/`,
`node_modules/`, and the lockfile stay out of it, and fails on any comment line longer than 100
columns, naming the file and line. Prettier's `printWidth` wraps code but never rewraps a comment,
and ESLint's `max-len` would read only the JS and TS and cost a devDependency, so the step is a
shell script with awk that counts columns in characters. A comment is a `//` line or a trailing
`//` after whitespace, a line within a `/* */` block, or, in shell and TOML, a `#` line or a
trailing `#` after whitespace. The step skips a `#MISE` line, which holds a task's description.

The browser type-check reads `dist/`: the browser cases' in-page modules read the declarations the
build ships. The test type-check doesn't: the tests import nothing from `dist/`.

## TypeScript

- `tsconfig.json` builds `src/` into `dist/`, and the check's source type-check checks the same
  sources with `--noEmit`. The foundation is read as a consumer reads it, through the install of
  the peer at the top level, here its devDependency: its shipped `.d.ts`, and the ambient `"*.css"`
  declaration its `./css` types subpath holds.
- `tsconfig.test.json` checks the Node-side tests and their helpers, which `node --test` runs under
  Node's type stripping, and the screenshots description, which the tooling's bin loads under the
  same stripping: the base's strictness and erasable syntax, on Node's module resolution and its
  types rather than the browser's. It never emits.
- `test/browser/tsconfig.json` checks the modules the browser tier's pages load, which stay `.js`,
  against the declarations `dist/` ships rather than the sources, which would declare the same
  custom elements twice. The foundation's sheets type as its `./css` types subpath declares them,
  as the sources' do. Beside them, `support/types.js`, which no page runs, holds values typed by
  those declarations, so one that narrows what a consumer may write fails there.

## pnpm

`pnpm-workspace.yaml` lists no packages: the repository is one package. The peers, the foundation
and the icons, and the tooling are each a `github:` devDependency installed at its release tag, and
need no setting there: pnpm guards only a git dependency below the top level (`blockExoticSubdeps`).

- `allowBuilds` refuses unrs-resolver's postinstall. unrs-resolver, under eslint-plugin-import-x and
  eslint-import-resolver-typescript, fetches its native binding when the optional dependency
  holding it is missing; pnpm installs that dependency.
- `minimumReleaseAge: 0` is Web Elemental's
  [narrowing](https://github.com/standards-lab/architecture/blob/main/standards/web-elemental/principles/packages-and-releases.md#pins)
  of rolling currency's [Why a release installs the day it
  ships](https://github.com/standards-lab/architecture/blob/main/principles/rolling-currency.md#why-a-release-installs-the-day-it-ships).

## Currency

`scripts/currency.sh` reads mise's outdated report at the error log level: mise warns on every run
that a GitHub release has no assets. A `github:` devDependency, the foundation, the icons, or the
tooling, is pinned to its repository's release tag, which the registry doesn't hold, so it is
compared with that repository's latest release. A peer, the foundation or the icons, is declared by
a caret range, which must admit that latest release so a consumer can declare it beside the components, by the release test's own
rule, `caretAdmits`. typescript is held to the newest version typescript-eslint's peer range
accepts. A pin held back from its latest is named, with its reason, in `mise.toml`'s `HOLDS` list,
in the format `scripts/currency.sh` gives. Each action a workflow uses is compared with its
repository's latest release.

## Lint

`eslint.config.js` lints every `.js` and `.ts` file outside `dist/`, the build, which is gitignored.
The suite and the scripts run on Node; `test/`'s `.js`, the modules a test page loads, run in the
browser.

Every suppression carries its reason: eslint-comments' `require-description` fails an ESLint
directive without one, and `ban-ts-comment` allows a TypeScript directive only with a description.

A `.css` import is a CSS module script: a declaration's `type: 'css'` attribute is matched by its
key's name or its quoted key, and an `import()` whose specifier ends in `.css`, a string or a
template whose last part does, is matched at that part and refused.

The layer's import rules:

- The layer is an element by its directory, matched from the root (`partialMatch: false`), with a
  second pattern for a file in a directory whose name starts with a dot, which micromatch's `**`
  never enters, so `./.well-known/` and `./..x/` stay in the layer.
- The rule's default is disallow, and it checks every origin (a package is external) and local
  files no element holds: an import passes only when a policy names its target, the layer or a
  package the table names, which the rule matches by its name, any subpath of it.
- A declaration file in the layer (the components hold none yet) has no runtime, so an import that
  resolves to one passes only as a type import, `import type` or `export type`, which tsc erases:
  the last policy refuses any other kind, and as the last whose selector matches it overrides the
  allow before it. The dependency's kind is the declaration's, so `import { type X }` is a value
  import here, as it is to `verbatimModuleSyntax`, which keeps it as `import {}` and so loads the
  file. `checkInternals` has the rule judge an import within the layer too, which the layer's
  policy allows. `internalPath` is a local file's path: a package imported by name, which the
  resolver takes to the `.d.ts` its build ships beside each `.js`, is the allows' to judge, not
  this policy's.
- The rule judges the file an import resolves to, never the specifier's text, and `no-unresolved`
  fails a specifier that names no file, so no import passes by naming none.
- `no-extraneous-dependencies` judges an import against `package.json`: a package name it doesn't
  declare in dependencies or peerDependencies, where the foundation and the icons are (a
  devDependency alone ships nothing, and `includeInternal` holds the package's own name, which resolves inside it, to the
  same), in every import form (`includeTypes`). `no-relative-packages` refuses a relative path that
  reaches another package's files.

## Format

Prettier formats the code, the JSON, and the stylesheets only: its default run would also rewrite
the Markdown, the YAML, and `pnpm-lock.yaml`. `.prettierignore` ignores every file, then lets every
directory and the code, JSON, and CSS files back in. Prettier also skips what `.gitignore` lists.

## Screenshots

`mise run screenshots` is a reviewer's look at the specimen pages, not a test, so it is never a
dependency of the check. The capture is web-tooling's web-screenshots bin, which takes the task's
arguments with or without a leading `--`. The task is `raw`: with dependencies, mise prefixes a
task's output through a pipe, and the terminal output's inline images need the terminal.

`scripts/screenshots.config.ts` captures the drawer's page in its viewport at a width at its dock,
48rem, and wider, and one below it, since the drawer's mode is the viewport's. Its open states open
the drawer as a user does, Enter on the toolbar's Documents button with the page's direction set
first, and wait for the slide to end. Each page's profiles are read from the foundation's registry
at its well-known global key, so a profile an extension page registers counts too.
