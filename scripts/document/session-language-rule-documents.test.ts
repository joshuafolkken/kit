import { describe, expect, it } from 'vitest'
import { read_unwrapped } from './ai-document-fixture'

// joshuafolkken/kit#7697: the English-only item for script strings once read as covering the prose
// of a script-posted comment, so scripts hard-coded English comments for a `ja` developer.
const OVERVIEW = 'prompts/collaboration-workflow/overview.md'
const RATIONALE = 'docs/maintainers/overview-rationale.md'
// The name the CLAUDE.md pointer quotes, and the words that mark overview.md's definition bullet.
const POINTER_NAME = 'AI docs'
const COLLECTIVE_TERM_DEFINITION = 'の総称として読む'

describe('the session-language rule for script-emitted text', () => {
	it('limits the English-only script item to standard output and excludes posted-comment prose', () => {
		const overview = read_unwrapped(OVERVIEW)

		expect(overview).toContain(
			'3. スクリプトの標準出力と Telegram の固定文字列（投稿コメントの説明文は含まない。次の行に従う）',
		)
		expect(overview).toContain('人が読む説明文を設定言語で書く')
	})

	// 2026-11-30: the user's collective term, read the same way by every session.
	it('defines the collective term for the agent-read instructions, docs/ left out', () => {
		const overview = read_unwrapped(OVERVIEW)

		expect(overview).toContain(
			'「エージェント指示」「AI ドキュメント」「AI docs」→ `CLAUDE.md`、`prompts/` の規則、`.claude/skills/`、`.claude/agents/` の総称として読む。人が読む `docs/` は含まない',
		)
	})

	// The definition lives in overview.md, which no session loads at start, so the resident file
	// points to it by the name the user types; that name must be one the definition carries.
	it('points every session from the resident CLAUDE.md to where the collective term is defined', () => {
		const resident = read_unwrapped('CLAUDE.md')
		const definition = read_unwrapped(OVERVIEW)
			.split('\n')
			.find((line) => line.includes(COLLECTIVE_TERM_DEFINITION))

		expect(resident).toContain(`\`${OVERVIEW}\` (also "${POINTER_NAME}")`)
		expect(definition).toContain(`「${POINTER_NAME}」`)
	})

	it('grounds posted-comment prose in session_language instead of denying a translation mechanism', () => {
		const rationale = read_unwrapped(RATIONALE)

		expect(rationale).not.toContain('no translation mechanism')
		expect(rationale).toContain('`JOSH_SESSION_LANG` through `session_language`')
	})
})
