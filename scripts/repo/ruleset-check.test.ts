import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { ruleset_check } from './ruleset-check'

const SONAR_QUBE = 'SonarQube'

function write_workflow(root: string, content: string): void {
	mkdirSync(path.join(root, '.github', 'workflows'), { recursive: true })
	writeFileSync(path.join(root, '.github', 'workflows', 'sonar-qube.yml'), content)
}

// A checkout holding only the SonarQube workflow, so exactly one check is expected.
const make_directory = temporary_directory('suite')
const scratch = make_directory('ruleset-check-test-')

write_workflow(scratch, `jobs:\n  sonar:\n    name: ${SONAR_QUBE}\n`)

describe('ruleset_check.expected_in', () => {
	it('expects the checks the workflow on disk reports', () => {
		expect(ruleset_check.expected_in(scratch)).toEqual([SONAR_QUBE])
	})

	it('expects nothing from a same-named workflow that reports none of the checks', () => {
		const own = make_directory('ruleset-check-own-')

		write_workflow(own, 'jobs:\n  build:\n    name: build\n')

		expect(ruleset_check.expected_in(own)).toEqual([])
	})
})
