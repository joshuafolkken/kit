#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { eslint_warm } from './eslint-warm'

// The detached warm-up `eslint_warm.start` spawns in the checkout to warm (joshuafolkken/kit#4720).

if (cli_entry.is_main(import.meta.url)) await eslint_warm.warm(process.cwd())
