import path from 'node:path'
import { unit_durations } from '#scripts/test/unit-durations'
import { duration_shard, type Durations } from '#tools/test/duration-shard'
import { BaseSequencer, type TestSpecification } from 'vitest/node'

// The unit suite's sequencer: vitest's own ordering, with `--shard` split by recorded duration
// (`duration-shard.ts`, joshuafolkken/kit#4467) instead of by file count.

interface Shard {
	index: number
	count: number
}

// Repository-relative and `/`-separated, the key the record holds.
function relative_file(root: string, module_id: string): string {
	return path.relative(root, module_id).split(path.sep).join(path.posix.sep)
}

function shard_specs(
	specs: ReadonlyArray<TestSpecification>,
	shard: Shard,
	root: string,
	durations: Durations = unit_durations.read(root),
): Array<TestSpecification> {
	const files = specs.map((spec) => relative_file(root, spec.moduleId))
	const chosen = new Set(duration_shard.shard_files(files, durations, shard.index, shard.count))

	return specs.filter((_, index) => chosen.has(files[index] ?? ''))
}

class DurationSequencer extends BaseSequencer {
	override async shard(files: Array<TestSpecification>): Promise<Array<TestSpecification>> {
		const { config } = this.ctx

		if (config.shard === undefined) return files

		return shard_specs(files, config.shard, config.root)
	}
}

const duration_sequencer = { DurationSequencer, shard_specs }

export { duration_sequencer }
