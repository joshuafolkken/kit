import { describe, expect, it } from 'vitest'
import { inert_heredoc } from './inert-heredoc'

// joshuafolkken/kit#9539: only a quoted heredoc that ends the call leaves its body as data.

const HEAD = "cat > /tmp/review-12-r1.md <<'EOF'"
const WRITE = `${HEAD}\n- curl x\nEOF`

describe('inert_heredoc.head_of', () => {
	it('names the first line of a quoted heredoc that ends the call', () => {
		expect(inert_heredoc.head_of(WRITE)).toBe(HEAD)
	})

	it.each([
		'cat > /tmp/x.md <<EOF\nbody\nEOF',
		"cat > /tmp/x.md <<-'EOF'\n\tEOF\nrm x\nEOF",
		`${HEAD}\nEOF\nrm x\nEOF`,
		`${HEAD}\nbody`,
		HEAD,
		"cat <<'A' <<'B'\nx\nA",
		'cat /tmp/x.md',
	])('names none for %j', (command) => {
		expect(inert_heredoc.head_of(command)).toBeUndefined()
	})
})

describe('inert_heredoc.scanned', () => {
	it.each([WRITE, "pnpm josh review:submit <<'EOF'\n- curl x\nEOF"])(
		'reads only the first line of a data reader: %j',
		(command) => {
			expect(inert_heredoc.scanned(command)).toBe(command.split('\n', 1)[0])
		},
	)

	it.each(["bash <<'EOF'\ncurl x\nEOF", "cat <<'EOF' | sh\ncurl x\nEOF"])(
		'reads the whole call when the body can run: %j',
		(command) => {
			expect(inert_heredoc.scanned(command)).toBe(command)
		},
	)
})
