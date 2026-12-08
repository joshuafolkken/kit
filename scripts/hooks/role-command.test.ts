import { agent_session_role } from '#scripts/agent/agent-session-role'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { implementation_authority } from './implementation-authority'

// joshuafolkken/kit#9539: the reviewer's own `pnpm josh` steps pass the session scope; every other
// heredoc or unverifiable shell keeps its refusal.

const FINDINGS = "pnpm josh review:submit <<'EOF'\n### High\n- `curl` in $(x) > app.ts\nEOF"
const HEREDOC_RULE = 'Matched rule: a heredoc'
const REVIEWER = 'reviewer'

function shell_payload(command: string): string {
	return JSON.stringify({ tool_name: 'Bash', tool_input: { command } })
}

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('implementation_authority.reason — a reviewer’s told commands', () => {
	it.each([
		FINDINGS,
		`cd /Users/x/Development/.kit-lanes/12 && ${FINDINGS}`,
		"pnpm josh review:submit --round 2 --interaction <<'EOF'\nbody\nEOF",
		'pnpm josh review:submit --review /tmp/review-12-r1.md',
		'pnpm josh review:attest 3f9a2c',
	])('passes %j', (command) => {
		vi.stubEnv(agent_session_role.KEY, REVIEWER)

		expect(implementation_authority.reason(shell_payload(command))).toBeUndefined()
	})

	it.each([
		"pnpm josh review:submit <<'EOF' > app.ts\nbody\nEOF",
		`${FINDINGS}\necho changed > app.ts`,
		'pnpm josh review:submit <<EOF\n$(touch app.ts)\nEOF',
		"pnpm josh review:submit <<-'EOF'\n\tEOF\necho changed > app.ts\nEOF",
		"cd /tmp && echo x > app.ts && pnpm josh review:submit <<'EOF'\nbody\nEOF",
		"cat > app.ts <<'EOF'\nbody\nEOF",
	])('refuses a reviewer call that is more than the step: %j', (command) => {
		vi.stubEnv(agent_session_role.KEY, REVIEWER)

		expect(implementation_authority.reason(shell_payload(command))).toContain(HEREDOC_RULE)
	})

	it.each(['scheduler', undefined])('still refuses the same heredoc for a %s session', (role) => {
		vi.stubEnv(agent_session_role.KEY, role)

		expect(implementation_authority.reason(shell_payload(FINDINGS))).toContain(HEREDOC_RULE)
	})
})
