#!/usr/bin/env tsx
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { no_theme_root } from '#tools/test/no-theme-root'

// The catalog-only entry `main:merge` runs on a conflicted catalog, kept apart from
// `generate-catalog.ts` because `command-derive.ts` imports that one: a bundle is one file, so a main
// guard there would fire for every command that carries it (joshuafolkken/kit#4186). Theme discovery is
// pinned before the catalog loads, as `command-derive-main.ts` pins it, so a `josh-theme-*` checkout
// beside kit does not write its value into the catalog.

async function main(): Promise<void> {
	Object.assign(process.env, no_theme_root.ENVIRONMENT)
	const { CATALOG_FILE, generate_catalog } = await import('./generate-catalog')

	writeFileSync(CATALOG_FILE, generate_catalog())
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()

const generate_catalog_main = { main }

export { generate_catalog_main }
