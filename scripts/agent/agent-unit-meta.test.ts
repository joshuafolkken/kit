import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { agent_unit_meta, type UnitMeta } from './agent-unit-meta'

const create_directory = temporary_directory('suite')
const AGENT_ID = 'a1'
const META_FILE = `agent-${AGENT_ID}.meta.json`

function read(text: string): UnitMeta | undefined {
	const directory = create_directory('agent-unit-meta-')

	writeFileSync(path.join(directory, META_FILE), text)

	return agent_unit_meta.read(directory, AGENT_ID)
}

describe('agent_unit_meta.read', () => {
	it('reads the fields it knows and drops the rest', () => {
		const meta = { toolUseId: 't1', agentType: 'producer', description: 'Build', finished: true }

		expect(read(JSON.stringify({ ...meta, other: 1 }))).toStrictEqual(meta)
	})

	it('reads a field of another type as missing, keeping the others', () => {
		const meta = read(JSON.stringify({ toolUseId: 7, agentType: 'producer', finished: 'yes' }))

		expect(meta?.agentType).toBe('producer')
		expect([meta?.toolUseId, meta?.finished]).toStrictEqual([undefined, undefined])
	})

	it.each(['', '{"toolUseId":', 'null', '[]', '"text"'])('reads %j as no record', (text) => {
		expect(read(text)).toBeUndefined()
	})

	it('reads a missing record, and a directory in its place, as none', () => {
		const directory = create_directory('agent-unit-meta-none-')

		expect(agent_unit_meta.read(directory, AGENT_ID)).toBeUndefined()
		mkdirSync(path.join(directory, META_FILE))
		expect(agent_unit_meta.read(directory, AGENT_ID)).toBeUndefined()
	})
})
