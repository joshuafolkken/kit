import { session_language } from '#scripts/josh/session-language'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_ship_park_prose } from './run-ship-park-prose'

// joshuafolkken/kit#7709: a `josh ship` supervisor park writes its prose in the session language.

const ISSUE = '7709'
const REASON = 'followup'
const LOG = `pnpm josh ship --log ${ISSUE}`
const SUPERVISOR = '`josh ship` の監督役が park しました'

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('run_ship_park_prose in Japanese', () => {
	it.each(['ja', ''])('writes the prose in Japanese under %j', (lang) => {
		vi.stubEnv(session_language.ENV_KEY, lang)

		expect(run_ship_park_prose.cap({ reason: REASON, kind: 'review', relaunches: '4' })).toEqual({
			lead: expect.stringContaining(`${SUPERVISOR}: dispatch 以降、レビュー停止`) as unknown,
			body: expect.stringContaining('上限 4 回を超え') as unknown,
		})
		expect(run_ship_park_prose.timed_out(REASON).lead).toContain('マージ待ちが時間切れ')
		expect(run_ship_park_prose.ci_infra(REASON).body).toContain('CI の基盤障害')
		expect(run_ship_park_prose.unattended(REASON, 'check').lead).toContain(
			`${SUPERVISOR}: 切り離した ship が \`${REASON}\` で止まり（原因: \`check\`）`,
		)
		expect(run_ship_park_prose.next_step(ISSUE)).toContain(`\`${LOG}\` で停止を読み`)
	})

	it('keeps the stage and the resume commands English', () => {
		vi.stubEnv(session_language.ENV_KEY, 'ja')

		expect(run_ship_park_prose.timed_out(REASON).lead).toContain(`\`${REASON}\``)
		expect(run_ship_park_prose.next_step(ISSUE)).toContain(`pnpm josh run:add ${ISSUE}`)
	})
})

describe('run_ship_park_prose in English', () => {
	it('writes the prose in English under en', () => {
		vi.stubEnv(session_language.ENV_KEY, 'en')

		expect(
			run_ship_park_prose.cap({ reason: REASON, kind: 'mechanical', relaunches: '4' }).lead,
		).toContain('the mechanical stop cap was exceeded')
		expect(run_ship_park_prose.timed_out(REASON).body).toContain('The merge wait at followup')
		expect(run_ship_park_prose.ci_infra(REASON).lead).toContain('Resume it once CI recovers.')
		expect(run_ship_park_prose.unattended(REASON, 'check').body).toContain(
			'no lane child or waiting session receives the stop',
		)
		expect(run_ship_park_prose.next_step(ISSUE)).toContain(`Read the stop with \`${LOG}\``)
	})
})

// joshuafolkken/kit#9738: a followup red on the same checks at the same head parks at once.
describe('run_ship_park_prose.same_checks', () => {
	it('names the repeat in Japanese under ja', () => {
		vi.stubEnv(session_language.ENV_KEY, 'ja')
		const prose = run_ship_park_prose.same_checks(REASON)

		expect(prose.lead).toContain(`${SUPERVISOR}: \`${REASON}\` で前回の停止と同じ head`)
		expect(prose.body).toContain('レーン子を再起動せずに Issue を park しました')
	})

	it('names the repeat in English under en', () => {
		vi.stubEnv(session_language.ENV_KEY, 'en')
		const prose = run_ship_park_prose.same_checks(REASON)

		expect(prose.lead).toContain(
			`stopped at \`${REASON}\` on the same failed checks at the same head`,
		)
		expect(prose.body).toContain('the lane child was not relaunched')
	})
})
