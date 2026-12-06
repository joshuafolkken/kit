import { describe, expect, it } from 'vitest'
import { prose_stale_locals } from './prose-stale-locals'

describe('prose_stale_locals.local_names', () => {
	it.each([
		[
			'a typed parameter',
			'function put(frame: number, styles: Uint16Array): void {}',
			['frame', 'styles'],
		],
		['an optional parameter', 'function put(styles?: number): void {}', ['styles']],
		['an arrow parameter', 'const f = (hit: Hit, index: number): void => {}', ['hit', 'index']],
		['a destructured parameter', 'function put({ a, b }: Pair): void {}', ['a', 'b']],
		[
			'a parameter with commas inside its type',
			'function put(map: Map<string, number>, box: { a: string, b: number }): void {}',
			['map', 'box'],
		],
		[
			'a parameter after a callback type',
			'function put(each: (value: number) => void, styles: Uint16Array): void {}',
			['each', 'styles'],
		],
		[
			'an indented local',
			'function f(): void {\n\tconst inner = 1\n\tlet other = 2\n}',
			['inner', 'other'],
		],
	])('reads %s', (_name, source, expected) => {
		expect(prose_stale_locals.local_names(source)).toEqual(expected)
	})

	it('reads no top-level declaration', () => {
		expect(prose_stale_locals.local_names('const styles = 1\nfunction put(): void {}')).toEqual([])
	})
})

describe('prose_stale_locals.local_names nesting', () => {
	it('reads parameters after nested generics and a function-typed generic', () => {
		const source =
			'function put(a: Map<string, Array<number>>, b: Set<() => void>, c: number): void {}'

		expect(prose_stale_locals.local_names(source)).toEqual(['a', 'b', 'c'])
	})
})
