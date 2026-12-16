import { describe, expect, it } from 'vitest'
import { git_path_quoting } from './git-path-quoting'

const PLAIN = 'plain-日本語.ts'

describe('Git path quoting with core.quotePath=false', () => {
	it.each([
		[PLAIN, PLAIN],
		['tab\tname.ts', String.raw`"tab\tname.ts"`],
		['quote".ts', String.raw`"quote\".ts"`],
		[String.raw`back\slash.ts`, String.raw`"back\\slash.ts"`],
		['line\nname.ts', String.raw`"line\nname.ts"`],
		['control\u{1}.ts', String.raw`"control\001.ts"`],
		['bell\u{7}.ts', String.raw`"bell\a.ts"`],
		['vertical\v.ts', String.raw`"vertical\v.ts"`],
	])('encodes and decodes %j', (file, quoted) => {
		expect(git_path_quoting.quote(file)).toBe(quoted)
		expect(git_path_quoting.unquote(quoted)).toBe(file)
	})
})
