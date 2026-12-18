#!/usr/bin/env tsx
import { cli_entry } from '#scripts/lib/cli-entry'
import { usage_tee } from './usage-tee'

if (cli_entry.is_main(import.meta.url)) await usage_tee.run()
