# Publishing to public npm

For kit maintainers releasing the package; projects that use kit can skip this page. Kit publishes each release to public npm only. `auto-tag.yml` starts the workflow on the release tag itself (`gh workflow run publish.yml --ref <tag>`), so the publish job publishes the tag's source revision and npm provenance records the tag's commit, even when `main` has moved on since the tag was created.

GitHub Packages receives no new versions; the versions already published there remain. A project that still installs kit from GitHub Packages stays on its last version there until it switches its install path to npm ([registry-migration.md](../registry-migration.md)).

## Which repositories publish

The registry decides: a repository publishes to npm when public npm already carries its `@joshuafolkken/` package (`npm_registry.published_package_name`); `private` in `package.json` is not read. `josh sync` then distributes kit's `publish.yml` to it, and `josh release` waits for the npm stage.

The first version is therefore published by hand, as below — trusted publishing needs the package to exist.

## Third-party notices

`THIRD-PARTY-NOTICES` at the repository root is committed and published (`package.json` `files`).
It lists every package installed with kit (its dependencies and theirs) or beside it as a peer
(its peer dependencies and theirs), with each package's license and notice files as the package
ships them. Entries are marked when their code is inlined into `dist/commands` and `dist/hooks`
(`INLINED_PACKAGES` in `scripts/build/build-hooks.ts`) or sent to the browser by
`run:board --serve`: the packages whose files it serves as installed (`run-board-serve-xterm.ts`),
and every package esbuild reports as an input of the board's browser bundle, read from an in-memory
build's metafile (`tools/license/notices-browser.ts`) rather than from the imports. An optional dependency kept to one platform is named, not read, so the file
is the same on every machine. Dev-only tooling is not listed.

- **`josh latest` regenerates it** in kit, after a successful update, so the file lands in the
  same change as the lockfile (`scripts/version/latest-notices.ts`; a consumer's `josh latest`
  never calls it). A failed regeneration fails `josh latest` and names the command to run.
- **Run `pnpm josh notices` by hand** when a dependency changes without `josh latest` (`pnpm add`,
  `pnpm update`, a Dependabot pull request), and commit the file with the change. It reads the
  installed packages only — no network.
- **Staleness fails CI**: `tools/license/notices.test.ts` compares the committed file with what the
  installed packages give, and checks that every package the browser bundle, the command bundles
  and the hook bundles carry is listed under that reason. `pnpm josh notices --check` runs the same
  comparison alone.
- The bundles carry no notice banner: the file ships in the same package beside `dist/`.

### License decisions

The owner's decisions on the licenses outside the common permissive set, made on 2026-12-03. They
record how kit carries each package and are not legal advice.

| License       | Packages                                                                                  | How kit carries them                                      | Decision and condition                                             |
| ------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------ |
| PSF-2.0       | `argparse@3.0.4` (through `js-yaml`)                                                      | Inlined into `dist/commands` and `dist/hooks`             | Accepted, while its license text ships in `THIRD-PARTY-NOTICES`    |
| LGPL-3.0-only | `eslint-plugin-sonarjs@4.2.2`, `@sonarsource/analyzer-commons-configurations@2.31.0-5284` | Peer dependency the consumer installs, run as a lint tool | Accepted, while never inlined into a bundle or served to a browser |
| BlueOak-1.0.0 | `minimatch@11.0.9`, `@isaacs/nonrecursive-glob-match@1.1.0`                               | In the peer closure                                       | Accepted                                                           |
| CC-BY-4.0     | `caniuse-lite@1.0.30001827`                                                               | In the peer closure; kit does not redistribute it         | Accepted                                                           |
| CC0-1.0       | `mdn-data@2.37.2`                                                                         | In the peer closure                                       | Accepted                                                           |

- **A package inlined into a bundle or sent to the browser carries a license from
  `SHIPPED_LICENSES`** (`scripts/build/build-hooks.ts`, beside `INLINED_PACKAGES`): the permissive
  ones only. `tools/license/notices.test.ts` → "ships inlined or browser code only under a license
  in SHIPPED_LICENSES" enforces it, the LGPL condition above included.
- **Any other license in the notices is one of the decisions above** (`INSTALLED_LICENSES` in
  `tools/license/notices.ts`); "lists no license the owner has not accepted" fails on a new one.
- A license outside `SHIPPED_LICENSES` among the shipped packages, or a new license anywhere in the
  notices, is the owner's decision: record it here first, and never add it to either list without one.

## One-time public npm setup

An npm account that owns the `@joshuafolkken` scope must publish the package once before its trusted publisher can be configured. Confirm that the account controls the scope and [enable two-factor authentication](https://docs.npmjs.com/configuring-two-factor-authentication/): npm requires it for the first direct publish. Complete any browser authentication in the browser; never share authentication or recovery codes. Inspect the tarball before publishing. The repository is public, but the tarball includes the distributed prompts, scripts, and AI configuration as well as compiled code.

From a checkout of the release tag, create and inspect the tarball:

```bash
pnpm pack --out /tmp/kit.tgz
tar -tzf /tmp/kit.tgz | less
```

Older release tags may carry `publishConfig.registry` pointing to GitHub Packages. Publishing that tarball directly can target GitHub Packages even with `--registry` on the command line. Unpack it into a temporary directory, remove only the registry selection from the packaged manifest, and repack it. This leaves the release checkout untouched:

```bash
KIT_PUBLIC_DIR=$(mktemp -d)
tar -xzf /tmp/kit.tgz -C "$KIT_PUBLIC_DIR"
cd "$KIT_PUBLIC_DIR/package"
pnpm pkg delete publishConfig
pnpm pack --out /tmp/kit-public.tgz
```

Publish from outside the pnpm project to avoid its `devEngines.packageManager` check. A maintainer's `~/.npmrc` may route the entire `@joshuafolkken` scope to GitHub Packages; `--registry` alone does not override that mapping. Set the scope registry for this command as well. This publish is npm, not pnpm: pnpm 12 refuses the `--@joshuafolkken:registry` flag (`unexpected argument`), and `pnpm login` keeps its token in pnpm's own `auth.ini`, which `npm publish` does not read:

```bash
cd /tmp
npm login --registry=https://registry.npmjs.org
npm whoami --registry=https://registry.npmjs.org
npm publish /tmp/kit-public.tgz --access public --registry=https://registry.npmjs.org '--@joshuafolkken:registry=https://registry.npmjs.org'
```

Complete any browser authentication prompt. Check the public npm registry before publishing: a version already published there cannot be published again. The same version in GitHub Packages does not prevent its first publication to public npm.

Once the package exists on npmjs.com, open its **Settings → Trusted publishing** page and add a GitHub Actions publisher with user or organization `joshuafolkken`, repository `kit`, and workflow filename `publish.yml`. Select the option that permits **direct `npm publish`**. New trusted publishers may permit staged publishing only by default; the release workflow uses direct publishing. The workflow grants `id-token: write` to the public npm job and uses npm's short-lived OIDC credentials, so it needs no long-lived npm token. See the [npm trusted publishing guide](https://docs.npmjs.com/trusted-publishers/).

After a release, verify the public registry directly without a local scope mapping:

```bash
curl -fsS 'https://registry.npmjs.org/@joshuafolkken%2fkit'
cd /tmp
npm view @joshuafolkken/kit version --userconfig /dev/null '--@joshuafolkken:registry=https://registry.npmjs.org'
```

Check the expected version and `latest` there. Immediately after a first publish, the version-specific metadata and tarball may become available before the package-wide metadata. Continue checking until the normal installation route resolves. A plain `npm view` on a maintainer's computer may silently use the `@joshuafolkken` mapping from `~/.npmrc` and report the last version left in GitHub Packages instead.
