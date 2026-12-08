import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { run_scratch_path } from './run-scratch-path'

const WORK = path.join(path.sep, 'work')
const ROOT = path.join(WORK, '.kit-lanes', '9534')
const DRAFT_NAME = 'josh-ship-body-9534.md'
const DRAFT = path.join(WORK, '.git', 'worktrees', '9534', DRAFT_NAME)

describe('run_scratch_path.is_run_scratch', () => {
	it.each([
		['the ship body draft', DRAFT],
		['a probe under .josh/tmp', path.join(ROOT, '.josh', 'tmp', '9534-runtime-probe.ts')],
		['a nested scratch file', path.join(ROOT, '.josh', 'tmp', 'scratch', 'a.ts')],
		['a relative scratch path', '.josh/tmp/handoff-9534.json'],
	])('counts %s', (_label, target) => {
		expect(run_scratch_path.is_run_scratch(target, ROOT)).toBe(true)
	})

	it.each([
		['a runtime file', path.join(ROOT, 'scripts', 'x.ts')],
		['the scratch directory itself', path.join(ROOT, '.josh', 'tmp')],
		['a sibling directory', path.join(ROOT, '.josh', 'tmp-other', 'x.ts')],
		['a draft-named file outside a git directory', path.join(ROOT, DRAFT_NAME)],
		['a path that escapes the checkout', path.join(ROOT, '..', 'x.ts')],
	])('does not count %s', (_label, target) => {
		expect(run_scratch_path.is_run_scratch(target, ROOT)).toBe(false)
	})
})
