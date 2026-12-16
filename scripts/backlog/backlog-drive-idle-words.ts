import type { IdleHeading } from '#scripts/issue/issue-human-stops-labelled'
import { RUN_STALLED_LABEL } from '#scripts/issue/issue-labels'
import { session_language } from '#scripts/josh/session-language'
import { run_board_seat_lines } from '#scripts/run/board/run-board-seat-lines'

// The sentences `backlog:drive` writes into its Telegram notices — idle, shortfall and a failed park
// requeue — one table per session language. The event stream keeps the English table; only the sent
// body follows the session language. Issue titles, label names and the board's own phrases stay as
// they are inside either.

interface IdleWords {
	// The column read from the rows kept beside their own registries — the person stops' headings
	// (`issue-human-stops-labelled.ts`) and the dated wait's sentence (`issue-not-before.ts`).
	column: keyof IdleHeading
	idle_head: string
	merged: (count: number) => string
	release_owed: (age: string) => string
	unreadable: string
	nothing_left: string
	dated_heading: string
	stalled_heading: string
	// The shortfall's lead: the board's `NO_CANDIDATE` phrase in English, its translation otherwise.
	no_candidate: string
	// The tail after the lead.
	shortfall: (free: number, running: number) => string
	// The tail after a parked issue's citation when its `run:add --retry` failed.
	requeue_failed: (key: string) => string
}

const ENGLISH_IDLE_WORDS: IdleWords = {
	column: 'en',
	idle_head: 'No child running and nothing left to dispatch.',
	merged: (count) => `Merged this run: ${String(count)}`,
	release_owed: (age) => `Release owed: oldest unreleased merge ${age} ago.`,
	unreadable: 'Remaining issues: unreadable',
	nothing_left: 'Nothing parked or dated is left.',
	dated_heading: 'Waiting on a date:',
	stalled_heading: `Stalled mechanically (${RUN_STALLED_LABEL}):`,
	no_candidate: run_board_seat_lines.NO_CANDIDATE,
	shortfall: (free, running) => `${String(free)} lane(s) free, ${String(running)} running.`,
	requeue_failed: (key) => `decided, but \`run:add ${key} --retry\` failed`,
}

const JAPANESE_IDLE_WORDS: IdleWords = {
	column: 'ja',
	idle_head: '実行中の子はなく、流せるものも残っていない。',
	merged: (count) => `このランでマージした数: ${String(count)}`,
	release_owed: (age) => `リリース待ち: 未リリースの最も古いマージは ${age} 前。`,
	unreadable: '残りの Issue: 読み取れなかった',
	nothing_left: 'park 中・日付待ちの Issue は残っていない。',
	dated_heading: '日付待ち:',
	stalled_heading: `機械的に停滞（${RUN_STALLED_LABEL}）:`,
	no_candidate: '着手できる Issue がない',
	shortfall: (free, running) => `空きレーン ${String(free)}、実行中 ${String(running)}。`,
	requeue_failed: (key) => `決定済みだが \`run:add ${key} --retry\` が失敗した`,
}

function words_for(lang: string): IdleWords {
	return session_language.is_japanese(lang) ? JAPANESE_IDLE_WORDS : ENGLISH_IDLE_WORDS
}

function session_words(): IdleWords {
	return words_for(session_language.resolve_session_lang().lang)
}

const backlog_drive_idle_words = {
	ENGLISH_IDLE_WORDS,
	JAPANESE_IDLE_WORDS,
	session_words,
	words_for,
}

export type { IdleWords }
export { backlog_drive_idle_words }
