import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cost_transcript } from './cost-transcript'
import { own_transcript } from './own-transcript'

vi.mock('./cost-transcript', () => ({
	cost_transcript: {
		transcript_directories: vi.fn(() => ['/projects/slug']),
		list_sessions_across: vi.fn(),
		read_optional: vi.fn(),
	},
}))

const TEXT = 'transcript text'

const SESSION = { modified_ms: 1, is_delegated: false, depth: 0 }
const FILE = { ...SESSION, session_id: 'own', path: '/projects/slug/own.jsonl' }
const OTHER = { ...SESSION, session_id: 'other', path: '/projects/slug/other.jsonl' }

describe('own_transcript.read', () => {
	beforeEach(() => {
		vi.mocked(cost_transcript.list_sessions_across).mockReturnValue([OTHER, FILE])
		vi.mocked(cost_transcript.read_optional).mockReturnValue(TEXT)
	})

	it('reads the file whose session id the environment names', () => {
		expect(own_transcript.read('/repo', { CLAUDE_CODE_SESSION_ID: 'own' })).toBe(TEXT)
		expect(cost_transcript.read_optional).toHaveBeenCalledWith(FILE)
	})

	it('is undefined outside a Claude session', () => {
		expect(own_transcript.read('/repo', {})).toBeUndefined()
	})

	it('is undefined when no file carries the session id', () => {
		expect(own_transcript.read('/repo', { CLAUDE_CODE_SESSION_ID: 'gone' })).toBeUndefined()
	})
})
