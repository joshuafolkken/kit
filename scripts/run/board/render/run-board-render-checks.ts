import { styleText } from 'node:util'
import type { TextColor } from '#scripts/run/board/run-board-labels'
import type { PrChecks } from '#scripts/run/event/run-event-checks'
import { run_board_render_shed } from './run-board-render-shed'

// A followup row's pull request (joshuafolkken/kit#3770): its number, the CI checks counted by how
// they stand — `PR 3765  ✓ 6  ⏳ 2`. A count of none is left out and a failure is red, so what needs
// a person stands out of a row of green.

const { is_shed } = run_board_render_shed
const GAP = '  '
const CHECK_ICONS = { pass: '✓', pending: '⏳', fail: '✗' } as const
// Each mark the legend can name, in its order, with its word.
const CHECK_WORDS: ReadonlyArray<readonly [string, string]> = [
	[CHECK_ICONS.pass, 'passed'],
	[CHECK_ICONS.pending, 'pending'],
	[CHECK_ICONS.fail, 'failed'],
]

function tinted(text: string, color: TextColor | undefined): string {
	return color === undefined ? text : styleText(color, text)
}

function count_part(icon: string, count: number, color?: TextColor): Array<string> {
	return count === 0 ? [] : [tinted(`${icon} ${String(count)}`, color)]
}

function counts_of(checks: PrChecks): Array<string> {
	return [
		...count_part(CHECK_ICONS.pass, checks.pass),
		...count_part(CHECK_ICONS.pending, checks.pending),
		...count_part(CHECK_ICONS.fail, checks.fail, 'red'),
	]
}

// `link` makes the number a link to the pull request (joshuafolkken/kit#4625); `PR` stays plain. A row
// that gives up `shed` cells leaves out the counts (`run-board-render-shed.ts`).
function checks_part(checks: PrChecks, link: (number: number) => string, shed = 0): string {
	return [`PR ${link(checks.pr)}`, ...(is_shed('counts', shed) ? [] : counts_of(checks))].join(GAP)
}

// The marks one row's part draws: each count it leaves in.
function marks_of(checks: PrChecks): Array<string> {
	const counts: ReadonlyArray<readonly [string, number]> = [
		[CHECK_ICONS.pass, checks.pass],
		[CHECK_ICONS.pending, checks.pending],
		[CHECK_ICONS.fail, checks.fail],
	]

	return counts.filter(([, count]) => count > 0).map(([icon]) => icon)
}

// What the legend says of the parts the rows draw (`drawn`): only the marks some part draws.
function legend_of(drawn: ReadonlyArray<PrChecks>): Array<string> {
	const marks = new Set(drawn.flatMap((checks) => marks_of(checks)))
	const shown = CHECK_WORDS.filter(([icon]) => marks.has(icon))
	const icons = shown.map(([icon]) => icon).join(' ')
	const words = shown.map(([, word]) => word).join(' · ')

	return shown.length === 0 ? [] : [`${icons} checks ${words}`]
}

const run_board_render_checks = { checks_part, legend_of }

export { run_board_render_checks }
