import path from 'node:path'
import type { OpenIssueData } from '#scripts/git/git-schemas'
import { session_language } from '#scripts/josh/session-language'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { backlog_drive } from './backlog-drive'
import { backlog_drive_fixture } from './backlog-drive-fixture'
import { backlog_drive_notified_store } from './backlog-drive-notified-store'
import { backlog_drive_park_sweep, type SweepPorts } from './backlog-drive-park-sweep'

// joshuafolkken/kit#9485: the parks `backlog:drive` sweeps on every watch pass.

const { FIRST_CHILD, harness, offer, state } = backlog_drive_fixture
const create_directory = temporary_directory()
const DATE = '2026-12-07T09:30Z'
const DECIDED = 9501
const WAITING = 9502
const OTHER = 9503
const READY = 9504
const BUSY = 9505
const LATEST = 9506

function issue(number: number, label?: string): OpenIssueData {
	const labels = label === undefined ? [] : [{ name: label }]

	return { number, title: `Issue ${String(number)}`, createdAt: DATE, labels }
}

function parked(number: number): OpenIssueData {
	return issue(number, 'needs-decision')
}

interface Recorded {
	ports: SweepPorts
	resolved: Array<string>
	sent: Array<string>
	requeued: Array<string>
}

function recorded(pool: Array<OpenIssueData>, overrides: Partial<SweepPorts> = {}): Recorded {
	const resolved: Array<string> = []
	const sent: Array<string> = []
	const requeued: Array<string> = []
	const ports: SweepPorts = {
		read_issues: async () => pool,
		resolve: async (key) => {
			resolved.push(key)

			return key === String(DECIDED)
		},
		is_busy: (key) => key === String(BUSY),
		is_latest: async (key) => key === String(LATEST),
		send: async (body) => {
			sent.push(body)

			return true
		},
		requeue: async (key) => {
			requeued.push(key)

			return true
		},
		notified: new Set(),
		save_notified: () => undefined,
		tried: new Set(),
		...overrides,
	}

	return { ports, resolved, sent, requeued }
}

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('backlog_drive_park_sweep.sweep — a failed requeue in Japanese', () => {
	it('words the tail in Japanese under ja, keeping the citation and the command', async () => {
		vi.stubEnv(session_language.ENV_KEY, 'ja')

		const { ports, sent } = recorded([parked(DECIDED)], { requeue: async () => false })

		await backlog_drive_park_sweep.sweep(state(), ports)

		expect(sent).toHaveLength(1)
		expect(sent[0]).toContain(
			`Issue ${String(DECIDED)} — 決定済みだが \`run:add ${String(DECIDED)} --retry\` が失敗した`,
		)
	})
})

describe('backlog_drive_park_sweep.sweep — one try per park', () => {
	it('requeues a decided park, the way --adopt does', async () => {
		const { ports, requeued } = recorded([parked(DECIDED), parked(WAITING)])

		await backlog_drive_park_sweep.sweep(state(), ports)

		expect(requeued).toStrictEqual([String(DECIDED)])
	})

	it('tells a person when the requeue of a decided park fails', async () => {
		vi.stubEnv(session_language.ENV_KEY, 'en')

		const { ports, sent } = recorded([parked(DECIDED)], { requeue: async () => false })

		await backlog_drive_park_sweep.sweep(state(), ports)

		expect(sent).toHaveLength(1)
		expect(sent[0]).toContain(
			`Issue ${String(DECIDED)} — decided, but \`run:add ${String(DECIDED)} --retry\` failed`,
		)
	})

	it('does not retry a park it failed to decide while it stays parked', async () => {
		const { ports, resolved } = recorded([parked(WAITING)])

		await backlog_drive_park_sweep.sweep(state(), ports)
		await backlog_drive_park_sweep.sweep(state(), ports)

		expect(resolved).toStrictEqual([String(WAITING)])
	})

	it('tries a park again once it left and was parked anew', async () => {
		const pool = [parked(WAITING)]
		const { ports, resolved } = recorded(pool)

		await backlog_drive_park_sweep.sweep(state(), ports)
		pool.length = 0
		await backlog_drive_park_sweep.sweep(state(), ports)
		pool.push(parked(WAITING))
		await backlog_drive_park_sweep.sweep(state(), ports)

		expect(resolved).toStrictEqual([String(WAITING), String(WAITING)])
	})
})

describe('backlog_drive_park_sweep.sweep while idle (ac-0cf88d5c)', () => {
	it('tries each parked issue not busy, and announces only those still waiting', async () => {
		const pool = [parked(DECIDED), parked(WAITING), issue(READY), parked(BUSY)]
		const { ports, resolved, sent } = recorded(pool)

		await backlog_drive_park_sweep.sweep(state(), ports)

		expect(resolved).toStrictEqual([String(DECIDED), String(WAITING)])
		expect(sent).toStrictEqual([backlog_drive_park_sweep.describe([parked(WAITING)])])
	})
})

describe('backlog_drive_park_sweep.sweep — the park notice (ac-6cb0d3f0)', () => {
	// joshuafolkken/kit#9551: a busy run is never idle, so a park waits on no idle pass to be decided.
	it('decides parks while lanes run, and announces those still waiting (ac-d211c564)', async () => {
		const { ports, resolved, sent } = recorded([parked(DECIDED), parked(WAITING)])

		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)

		expect(resolved).toStrictEqual([String(DECIDED), String(WAITING)])
		expect(sent).toStrictEqual([backlog_drive_park_sweep.describe([parked(WAITING)])])
	})

	it('folds several parks into one message', async () => {
		const { ports, sent } = recorded([parked(WAITING), parked(OTHER)])

		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)

		expect(sent).toStrictEqual([
			backlog_drive_park_sweep.describe([parked(WAITING), parked(OTHER)]),
		])
	})

	it('announces a park once while it stays parked', async () => {
		const { ports, sent } = recorded([parked(WAITING)])

		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)
		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)

		expect(sent).toHaveLength(1)
	})

	it('announces a park again after it left the parked set', async () => {
		const pool = [parked(WAITING)]
		const { ports, sent } = recorded(pool)

		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)
		pool[0] = issue(WAITING)
		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)
		pool[0] = parked(WAITING)
		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)

		expect(sent).toHaveLength(2)
	})
})

// A sweep whose announced record is read from and written to `file`, as a restarted process would.
function stored(pool: Array<OpenIssueData>, file: string): Recorded {
	const notified = backlog_drive_notified_store.load(file)
	const result = recorded(pool, { notified })

	result.ports.save_notified = (): void => {
		backlog_drive_notified_store.save(notified, file)
	}

	return result
}

describe('backlog_drive_park_sweep.sweep — notices survive a restart (#9643)', () => {
	it('announces once across two independent sweeps sharing a stored record (ac-45c12b5f)', async () => {
		const file = path.join(create_directory('notified-'), 'n.json')
		const pool = [parked(WAITING)]
		const first = stored(pool, file)

		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), first.ports)
		const second = stored(pool, file)

		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), second.ports)

		expect(first.sent).toHaveLength(1)
		expect(second.sent).toHaveLength(0)
	})

	it('does not announce an issue again when it returns from busy (ac-39f5f25f)', async () => {
		let is_busy = false
		const { ports, sent } = recorded([parked(WAITING)], { is_busy: () => is_busy })

		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)
		is_busy = true
		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)
		is_busy = false
		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)

		expect(sent).toHaveLength(1)
	})
})

describe('backlog_drive_park_sweep.sweep — a failed read (#9643)', () => {
	it('keeps the announced record when the pool read fails', async () => {
		let pool: Array<OpenIssueData> | undefined = [parked(WAITING)]
		const { ports, sent } = recorded([], { read_issues: async () => pool })

		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)
		pool = undefined
		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)
		pool = [parked(WAITING)]
		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)

		expect(sent).toHaveLength(1)
	})
})

describe('backlog_drive_park_sweep.sweep — a josh latest park (ac-d211c564)', () => {
	it('holds a josh latest park while lanes run, then decides it on an idle pass', async () => {
		const { ports, resolved, sent } = recorded([parked(LATEST)])

		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)
		expect(resolved).toStrictEqual([])
		expect(sent).toStrictEqual([backlog_drive_park_sweep.describe([parked(LATEST)])])
		await backlog_drive_park_sweep.sweep(state(), ports)

		expect(resolved).toStrictEqual([String(LATEST)])
	})
})

describe('backlog_drive_park_sweep.sweep — best-effort', () => {
	it('retries a notice whose send failed', async () => {
		const { ports } = recorded([parked(WAITING)], { send: async () => false })

		await backlog_drive_park_sweep.sweep(state([FIRST_CHILD]), ports)

		expect(ports.notified).toStrictEqual(new Set())
	})

	it('drops a sweep whose read throws', async () => {
		const read_issues = vi.fn(async () => {
			throw new Error('offline')
		})
		const { ports, sent } = recorded([], { read_issues })

		await expect(backlog_drive_park_sweep.sweep(state(), ports)).resolves.toBeUndefined()
		expect(sent).toStrictEqual([])
	})
})

describe('backlog_drive — the parks port', () => {
	it('sweeps the parks on a watch pass, with or without children in flight', async () => {
		const idle = harness({ offers: [{ ...offer('watch'), answer: 'parked' }] })
		const running = harness({ offers: [offer('watch')] })
		const parks = vi.fn(async () => undefined)

		await backlog_drive.run_pass(state(), true, { ...idle.ports, parks })
		await backlog_drive.run_pass(state([FIRST_CHILD]), true, { ...running.ports, parks })

		expect(parks).toHaveBeenCalledTimes(2)
	})

	it('does not sweep on a stop pass, which ends the drive', async () => {
		const stopping = harness({ offers: [offer('stop')] })
		const parks = vi.fn(async () => undefined)

		await backlog_drive.run_pass(state(), true, { ...stopping.ports, parks })

		expect(parks).not.toHaveBeenCalled()
	})
})
