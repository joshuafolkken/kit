# Release

For kit maintainers publishing a new version of `@joshuafolkken/kit`; projects that use kit can skip this page. To release a project that uses kit, see [`josh release`](../josh-commands-automation.md#josh-release), whose consumer-repository list names the workflows it needs.

## When to use it

Merged work has landed since the last version change and you want it published. A person instructs the release: typing `pnpm josh release` in a terminal, or `リリースして` (or `release`) as a line of their own in the current turn of the main session (a message sent mid-turn included), which then runs it. A run never decides to release, and no workflow keyword does.

## Steps

1. Ask whether a release is owed with [`josh release:scope`](../josh-commands-automation.md#josh-releasescope). `unknown` never means skip.
2. Run [`josh release`](../josh-commands-automation.md#josh-release). It raises the version from the merges since the last one, merges the release pull request and waits for the version tag. Its dry-run option only reports.
3. The tag starts the publish job to public npm, the only registry kit publishes to ([publishing.md](./publishing.md#publishing-to-public-npm)).

[`josh bump`](../josh-commands-automation.md#josh-bump) is the manual alternative; after a manual bump, update `docs/` before committing.

## Check it worked

- `josh release` ends with the tag found.
- The public registry serves the new version — query it the way [publishing.md](./publishing.md#one-time-public-npm-setup) describes, since a plain lookup can answer with the last version left in GitHub Packages.

## Common failures

- The release branch already exists, the default branch cannot be read, or the tag never appears: `josh release` stops and says which ([`josh release`](../josh-commands-automation.md#josh-release)).
- Public npm lacks the version: check the `publish-npm` job's result ([publishing.md](./publishing.md#publishing-to-public-npm)). GitHub Packages staying at an older version is expected; kit no longer publishes there.
