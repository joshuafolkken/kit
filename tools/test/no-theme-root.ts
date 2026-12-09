import os from 'node:os'
import path from 'node:path'

// **Theme add-on discovery pinned to a project that does not exist**: `run:board` reads the
// `josh-theme-*` directories beside the checkout (`run-board-theme-addon-find.ts`), so a theme
// repository a developer keeps there joined kit's themes. The parent does not exist either, so no
// sibling is read. The unit suites (`unit-projects.ts`) and `command:derive` (`command-derive-main.ts`)
// both run under it, so neither a theme list a test compares nor kit's docs change on that machine alone.
// Kept apart from the finder: the Vitest config loads this file natively, and it imports Node alone.
const NO_THEME_ROOT = path.join(os.tmpdir(), 'josh-no-theme-root', 'project')

// The environment that pins discovery there; a suite about discovery stubs `JOSH_BOARD_THEME_ROOT` itself.
const ENVIRONMENT: Readonly<Record<string, string>> = { JOSH_BOARD_THEME_ROOT: NO_THEME_ROOT }

const no_theme_root = { ENVIRONMENT, NO_THEME_ROOT }

export { no_theme_root }
