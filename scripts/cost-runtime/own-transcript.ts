import { cost_transcript } from './cost-transcript'
import { own_session } from './own-session'

// The running session's own transcript text, found by its session id among every transcript
// directory of this checkout; `undefined` outside a Claude session or when no file matches.
// `run-cut-digest.ts` digests it and `design-consultation.ts` counts its consultations
// (joshuafolkken/kit#9546).
function read(cwd: string, environment: NodeJS.ProcessEnv): string | undefined {
	if (own_session.session_id_of(environment) === undefined) return undefined

	const files = cost_transcript.list_sessions_across(cost_transcript.transcript_directories(cwd))
	const selection = own_session.select_own_session(files, environment)
	if (selection.kind === 'absent') return undefined

	const file = files[selection.index]

	return file === undefined ? undefined : cost_transcript.read_optional(file)
}

const own_transcript = { read }

export { own_transcript }
