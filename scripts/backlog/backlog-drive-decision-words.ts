import { issue_cite } from '#scripts/issue/issue-cite'
import { session_language } from '#scripts/josh/session-language'

// The prose of the decision `backlog:drive` comments on a park it decides (`backlog-drive-after-merge.ts`):
// it follows the session language (`prompts/collaboration-workflow/overview.md`); the heading and the
// `Auto-decided: ` prefix it sits under are matched, so they stay English there.

interface DecisionWords {
	recommended: (pick: string) => string
	choice: (pick: string, over: string) => string
	no_other: string
	other: (options: string) => string
	reason: string
	latest: (stash: string) => string
	blocked: (blocker: string) => string
	neutral: (paths: ReadonlyArray<string>) => string
	review_round: string
}

function english_latest(stash: string): string {
	return `Taking the recommended josh latest: updated in the primary checkout with the protected pins kept, stashed as "${stash}" for this Issue's relaunch.`
}

function japanese_latest(stash: string): string {
	return `推奨の josh latest を実行した。メインのチェックアウトで更新し、保護された pin は変わらず、この Issue の再開に渡す stash「${stash}」に入れた。`
}

function english_blocked(blocker: string): string {
	return `Taking the recommended wait: ${issue_cite.plain_for('github', blocker)} carries the park's cause, so this Issue waits on it and resumes on its merge.`
}

function japanese_blocked(blocker: string): string {
	return `推奨の待ちを採った。${issue_cite.plain_for('github', blocker)} が park の原因を運んでいるので、この Issue はその待ちにし、そのマージで再開する。`
}

function english_neutral(paths: ReadonlyArray<string>): string {
	return `Taking the recommended change: every path it names is a test, a type declaration or a document (${paths.join(', ')}), so no behavior changes. Change only these paths.`
}

function japanese_neutral(paths: ReadonlyArray<string>): string {
	return `推奨の変更を採った。名前の挙がったパスはすべてテスト・型宣言・文書（${paths.join('、')}）で、動作は変わらない。変えるのはこのパスだけにする。`
}

function english_recommended(pick: string): string {
	return `Taking recommended option ${pick}: tier A, no person's permission needed.`
}

function english_choice(pick: string, over: string): string {
	return `option ${pick} over ${over}`
}

function english_other(options: string): string {
	return `option ${options}`
}

function japanese_recommended(pick: string): string {
	return `推奨案 ${pick} を選ぶ。tier A で、人の許可は要らない。`
}

function japanese_choice(pick: string, over: string): string {
	return `案 ${pick} を選ぶ（${over}）`
}

function japanese_other(options: string): string {
	return `案 ${options} より優先`
}

const EN: DecisionWords = {
	recommended: english_recommended,
	choice: english_choice,
	no_other: 'no other option',
	other: english_other,
	reason:
		' because the park had no recommendation and it is the first reversible option with the smallest change (not tier C, no permission, no size approval).',
	latest: english_latest,
	blocked: english_blocked,
	neutral: english_neutral,
	review_round:
		'Taking the recommended extra review round: the recorded review no longer covers this run and the final round was spent, so one more round is granted and the Issue ships again. The driver grants it once per Issue.',
}

const JA: DecisionWords = {
	recommended: japanese_recommended,
	choice: japanese_choice,
	no_other: 'ほかに案は無い',
	other: japanese_other,
	reason:
		'。推奨案が無く、戻せる案（tier C でなく、許可もサイズ承認も要らない）のうち変更が最も小さい最初の案だから。',
	latest: japanese_latest,
	blocked: japanese_blocked,
	neutral: japanese_neutral,
	review_round:
		'推奨の最終レビューの追加を採った。記録済みのレビューはこのランを覆わなくなり、最終ラウンドは使い切っていたので、ラウンドを 1 回足して出荷し直す。足すのはこの Issue で 1 回だけ。',
}

function words(): DecisionWords {
	return session_language.is_japanese(session_language.resolve_session_lang().lang) ? JA : EN
}

const backlog_drive_decision_words = { words }

export { backlog_drive_decision_words }
