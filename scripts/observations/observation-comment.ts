import { session_language } from '#scripts/josh/session-language'

// **An observation-ledger line seen while a pull request is open is posted on its issue**
// (joshuafolkken/kit#5197): `followup` reruns a CI job red only outside the change during its CI wait,
// after the ledger's last commit, so a line appended to the tree would need a push of its own and
// restart CI. The comment is the sighting's record for a person; nothing carries it into the ledger
// (the carry went with the review rounds' move out of the tree, joshuafolkken/kit#9509).

const HEADING = '### Observation recorded while the pull request was open'
// Only the note is for a person to read, so only it follows the session language
// (joshuafolkken/kit#7665).
const JAPANESE_NOTE =
	'観察台帳ではなくここに残す: コミットの後に追記した行は開いている pull request に push され、CI をやり直させるため。'
const ENGLISH_NOTE =
	'Kept here rather than in the observation ledger: a line appended after the commit would be pushed onto the open pull request and restart its CI.'
const CODE_FENCE = '```'

function note(): string {
	const { lang } = session_language.resolve_session_lang()

	return session_language.is_japanese(lang) ? JAPANESE_NOTE : ENGLISH_NOTE
}

function body_of(lines: ReadonlyArray<string>): string {
	return [HEADING, '', note(), '', CODE_FENCE, ...lines, CODE_FENCE].join('\n')
}

const observation_comment = { body_of, HEADING }

export { observation_comment }
