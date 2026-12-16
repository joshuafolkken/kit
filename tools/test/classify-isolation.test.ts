import { existsSync } from 'node:fs'
import { classify_isolation } from '#tools/test/classify-isolation'
import { describe, expect, it } from 'vitest'

const { classify_pure_files, is_pure_candidate, render_pure_files, requires_isolation } =
	classify_isolation

// Each string carries exactly one isolation condition from the classifier's documented five.
const ISOLATING_SOURCES: ReadonlyArray<[string, string]> = [
	['module mock', 'vi.mock("./thing")'],
	['spy', 'vi.spyOn(target, "run")'],
	['env stub', 'vi.stubEnv("KEY", "value")'],
	['global stub', 'vi.stubGlobal("process", fake)'],
	['reset modules', 'vi.resetModules()'],
	['env assignment', 'process.env.FOO = "bar"'],
	['env bracket assignment', 'process.env["FOO"] = "bar"'],
	['env delete', 'delete process.env.FOO'],
	['execSync', 'execSync("ls")'],
	['spawnSync', 'const r = spawnSync("git", ["status"])'],
	['execa', 'await execa("node", ["x.js"])'],
	['child_process import', 'import { fork } from "node:child_process"'],
	['file write', 'writeFileSync(target, data)'],
	['mkdir', 'mkdirSync(directory)'],
	['shared file write helper', "write_file(root, 'a.txt', data)"],
	['remove', 'rmSync(target)'],
]

// Reads, comparisons and the word "exec" inside a shell string must stay pure.
const PURE_SOURCES: ReadonlyArray<[string, string]> = [
	['env read', 'const value = process.env.FOO'],
	['env comparison', 'if (process.env.FOO === "bar") return'],
	['file read', 'const text = readFileSync(source, "utf8")'],
	['regex exec', 'const match = pattern.exec(input)'],
	['pnpm exec string', 'const step = "run: pnpm exec eslint"'],
	['existence check', 'expect(existsSync(target)).toBe(true)'],
]

describe('requires_isolation — the five documented conditions', () => {
	it('flags every isolating source', () => {
		for (const [label, source] of ISOLATING_SOURCES) {
			expect(requires_isolation(source), label).toBe(true)
		}
	})

	it('leaves pure sources alone', () => {
		for (const [label, source] of PURE_SOURCES) {
			expect(requires_isolation(source), label).toBe(false)
		}
	})
})

describe('classify_pure_files — the generated candidate list', () => {
	const candidates = classify_pure_files()

	it('returns a sorted, duplicate-free list of files that exist on disk', () => {
		expect(candidates.length).toBeGreaterThan(0)
		expect(new Set(candidates).size).toBe(candidates.length)
		expect([...candidates].toSorted(classify_isolation.by_code_point)).toEqual(candidates)
		for (const file of candidates) expect(existsSync(file), file).toBe(true)
	})

	it('classifies every returned file as a pure candidate', () => {
		for (const file of candidates) expect(is_pure_candidate(file), file).toBe(true)
	})

	// A file that needs isolation no pattern can see stays isolated (kit#9781's regeneration).
	it('leaves out a file known to need isolation though no pattern matches it', () => {
		const memo_test = 'scripts/run/board/theme/run-board-theme-style-memo.test.ts'

		expect(is_pure_candidate(memo_test)).toBe(false)
		expect(candidates).not.toContain(memo_test)
	})
})

describe('render_pure_files — the regenerated artifact', () => {
	it('emits the generated banner and one quoted entry per file', () => {
		const rendered = render_pure_files(['a/one.test.ts', 'b/two.test.ts'])

		expect(rendered).toContain('// GENERATED FILE — do not edit by hand.')
		expect(rendered).toContain("\t'a/one.test.ts',")
		expect(rendered).toContain("\t'b/two.test.ts',")
		expect(rendered).toContain('export { PURE_FILES }')
	})
})
