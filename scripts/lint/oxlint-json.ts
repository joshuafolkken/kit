import { buffered_process } from '#scripts/lib/buffered-process'
import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'

// One Oxlint run read as JSON: its findings, or its resolved configuration. `output` stays beside the
// value because Oxlint prints its error as text when its configuration fails to load.

const span_schema = z.object({ line: z.number(), column: z.number() })
const diagnostic_schema = z.object({
	code: z.string().optional(),
	filename: z.string(),
	message: z.string(),
	labels: z.array(z.object({ span: span_schema })),
})
const report_schema = z.object({ diagnostics: z.array(diagnostic_schema) })

type Diagnostic = z.infer<typeof diagnostic_schema>

interface Answer<T> {
	output: string
	value: T | undefined
}

async function read<T>(
	command_arguments: ReadonlyArray<string>,
	root: string,
	schema: z.ZodType<T>,
): Promise<Answer<T>> {
	const command = ['exec', 'oxlint', ...command_arguments]
	const { output } = await buffered_process.run_buffered_direct(command, { cwd: root })

	return { output, value: json_value.parse_with(output, schema) }
}

async function diagnostics(
	command_arguments: ReadonlyArray<string>,
	root: string,
): Promise<Answer<ReadonlyArray<Diagnostic>>> {
	const { output, value } = await read([...command_arguments, '--format=json'], root, report_schema)

	return { output, value: value?.diagnostics }
}

const oxlint_json = { diagnostics, read }

export type { Diagnostic }
export { oxlint_json }
