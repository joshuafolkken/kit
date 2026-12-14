import { cli_entry } from '#scripts/lib/cli-entry'
import { fix_gh_packages } from './fix-gh-packages'

// The entry `version:gh-packages` routes to. `fix-gh-packages.ts` keeps its real-path guard for a
// consumer's `prepare`, which runs it through a symlink; the dispatcher sets the script's real path,
// so the canonical guard lives here.
if (cli_entry.is_main(import.meta.url)) await fix_gh_packages.main()
