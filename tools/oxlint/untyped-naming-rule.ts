import { held_type, type HeldType, type SyntaxNode } from '#tools/oxlint/held-type'
import type { Rule, Scope } from 'eslint'

// `@typescript-eslint/naming-convention` for the selectors of `eslint/rules/naming-convention.js`,
// without typescript-eslint: it refuses to load beside TypeScript 7. A `types` selector applies where
// the declaration alone says the type (`held-type.ts`); a name whose type it does not say falls to the
// selectors beside it. The schema rejects an option this rule does not read.

type NameSelector =
	| 'variable'
	| 'function'
	| 'parameter'
	| 'typeLike'
	| 'enumMember'
	| 'classProperty'
	| 'classMethod'
	| 'objectLiteralProperty'
	| 'typeProperty'

interface NamingOption {
	selector: NameSelector
	format: ReadonlyArray<string>
	modifiers?: ReadonlyArray<string>
	types?: ReadonlyArray<HeldType>
	prefix?: ReadonlyArray<string>
	filter?: { regex: string; match: boolean }
	leadingUnderscore?: 'allow' | 'forbid'
	trailingUnderscore?: 'allow' | 'forbid'
}

// The members read here of nodes ESTree does not describe.
interface NamedNode {
	type: string
	name?: string | NamedNode
	value?: unknown
	key?: NamedNode
	id?: NamedNode
	kind?: string
	parent?: NamedNode
}

interface Traits {
	modifiers: ReadonlyArray<string>
	held?: HeldType | undefined
}

interface Failure {
	part: 'format' | 'prefix'
	allowed: ReadonlyArray<string>
}

type Check = (selector: NameSelector, node: NamedNode, traits?: Traits) => void

const LABELS: Record<NameSelector, string> = {
	variable: 'Variable',
	function: 'Function',
	parameter: 'Parameter',
	typeLike: 'Type',
	enumMember: 'Enum Member',
	classProperty: 'Class Property',
	classMethod: 'Class Method',
	objectLiteralProperty: 'Object Literal Property',
	typeProperty: 'Type Property',
}
const NO_TRAITS: Traits = { modifiers: [] }
// Above any count of modifiers.
const TYPES_RANK = 100
const MISPLACED_UNDERSCORE = /(?:^_)|__|(?:_$)/u
const IDENTIFIER = /^[$_\p{ID_Start}][$\p{ID_Continue}]*$/u

const FORMATS: Record<string, (name: string) => boolean> = {
	snake_case: (name) => name === name.toLowerCase() && !MISPLACED_UNDERSCORE.test(name),
	UPPER_CASE: (name) => name === name.toUpperCase() && !MISPLACED_UNDERSCORE.test(name),
	camelCase: (name) => !/(?:^\p{Lu})|_/u.test(name),
	PascalCase: (name) => !/(?:^\p{Ll})|_/u.test(name),
}

const FIELD = ':matches(PropertyDefinition, TSAbstractPropertyDefinition)[computed=false]'
const METHOD =
	':matches(MethodDefinition, TSAbstractMethodDefinition)[computed=false][kind="method"]'
const HOLDS_FUNCTION = '[value.type=/FunctionExpression$/]'

// Nodes that carry their one name themselves.
const NAMED_NODES: Partial<Record<NameSelector, string>> = {
	typeLike:
		':matches(ClassDeclaration, ClassExpression)[id], TSEnumDeclaration, TSInterfaceDeclaration, TSTypeAliasDeclaration, TSTypeParameterDeclaration > TSTypeParameter',
	enumMember: 'TSEnumMember',
	classProperty: `${FIELD}:not(${HOLDS_FUNCTION})`,
	classMethod: `${FIELD}${HOLDS_FUNCTION}, ${METHOD}`,
	objectLiteralProperty: `:not(ObjectPattern) > Property[computed=false][kind="init"]:not(${HOLDS_FUNCTION})`,
	typeProperty:
		'TSPropertySignature[computed=false]:not([typeAnnotation.typeAnnotation.type="TSFunctionType"])',
}
// Nodes whose names, destructured ones included, are the variables the scope says they declare.
const DECLARING_NODES =
	'VariableDeclarator, FunctionDeclaration, TSDeclareFunction, TSEmptyBodyFunctionExpression, FunctionExpression, ArrowFunctionExpression'
const DEFINITION_SELECTORS: Partial<Record<string, NameSelector>> = {
	Variable: 'variable',
	FunctionName: 'function',
	Parameter: 'parameter',
}

const UNDERSCORE = { enum: ['allow', 'forbid'] }
const OPTIONS_SCHEMA: Exclude<Rule.RuleMetaData['schema'], undefined> = {
	type: 'array',
	items: {
		type: 'object',
		additionalProperties: false,
		required: ['selector', 'format'],
		properties: {
			selector: { enum: Object.keys(LABELS) },
			format: { type: 'array', items: { enum: Object.keys(FORMATS) } },
			modifiers: { type: 'array', items: { enum: ['const', 'exported'] } },
			types: { type: 'array', items: { enum: ['boolean', 'string', 'number', 'array'] } },
			prefix: { type: 'array', items: { type: 'string' } },
			filter: { type: 'object' },
			leadingUnderscore: UNDERSCORE,
			trailingUnderscore: UNDERSCORE,
		},
	},
}

function text_of(node: NamedNode): string {
	return typeof node.name === 'string' ? node.name : String(node.value)
}

function own_name(node: NamedNode): NamedNode {
	return node.key ?? node.id ?? (node.name as NamedNode)
}

// The option with a filter decides first, then one with types, then the one that names more modifiers.
function rank(option: NamingOption): number {
	if (option.filter) return Infinity

	return (option.types ? TYPES_RANK : 0) + (option.modifiers?.length ?? 0)
}

function holds_type({ types }: NamingOption, held: HeldType | undefined): boolean {
	return types === undefined || (held !== undefined && types.includes(held))
}

function applies(option: NamingOption, name: string, { modifiers, held }: Traits): boolean {
	const { filter } = option
	if (filter && new RegExp(filter.regex, 'u').test(name) !== filter.match) return false
	if (!holds_type(option, held)) return false

	return (option.modifiers ?? []).every((modifier) => modifiers.includes(modifier))
}

// `forbid` needs no branch: a format that takes underscores already rejects one at either end.
function trim_allowed(option: NamingOption, name: string): string {
	const start = option.leadingUnderscore === 'allow' && name.startsWith('_') ? 1 : 0
	const trimmed = name.slice(start)

	return option.trailingUnderscore === 'allow' && trimmed.endsWith('_')
		? trimmed.slice(0, -1)
		: trimmed
}

// The part of the option the name fails, `undefined` when it fits. A prefix is no part of the formatted name.
// A key that needs quotes fits no format; a filter is what lets one through.
function failure_of(option: NamingOption, name: string): Failure | undefined {
	const { format: formats, prefix: prefixes = [''] } = option
	const trimmed = trim_allowed(option, name)
	const prefix = prefixes.find((start) => trimmed.startsWith(start))
	if (prefix === undefined) return { part: 'prefix', allowed: prefixes }
	const rest = trimmed.slice(prefix.length)
	const is_fit = IDENTIFIER.test(name) && formats.some((format) => FORMATS[format]?.(rest))

	return is_fit ? undefined : { part: 'format', allowed: formats }
}

function is_export(node: NamedNode | undefined): boolean {
	return /^Export(?:Default|Named)Declaration$|^ExportSpecifier$/u.test(node?.type ?? '')
}

function modifiers_of(variable: Scope.Variable, definition: Scope.Definition): Array<string> {
	const declaration = (definition.parent ?? definition.node) as NamedNode
	const is_exported =
		is_export(declaration.parent) ||
		variable.references.some((reference) => is_export((reference.identifier as NamedNode).parent))

	return [...(declaration.kind === 'const' ? ['const'] : []), ...(is_exported ? ['exported'] : [])]
}

// A variable can have a definition elsewhere too, as a repeated `var` does.
function check_declared(variable: Scope.Variable, node: unknown, check: Check): void {
	for (const definition of variable.defs) {
		const selector = DEFINITION_SELECTORS[definition.type]

		if (selector && definition.node === node) {
			check(selector, definition.name, {
				modifiers: modifiers_of(variable, definition),
				held: held_type.of_declarator(definition.node as SyntaxNode),
			})
		}
	}
}

function create_check(context: Rule.RuleContext): Check {
	const options = (context.options as Array<NamingOption>).toSorted(
		(left, right) => rank(right) - rank(left),
	)

	return (selector, node, traits = NO_TRAITS) => {
		const name = text_of(node)
		const option = options.find(
			(entry) => entry.selector === selector && applies(entry, name, traits),
		)
		const failure = option && failure_of(option, name)
		if (!failure) return
		const data = { label: LABELS[selector], name, allowed: failure.allowed.join(', ') }

		context.report({ node: node as unknown as Rule.Node, messageId: failure.part, data })
	}
}

function create(context: Rule.RuleContext): Rule.RuleListener {
	const check = create_check(context)
	const named = Object.entries(NAMED_NODES).map(([selector, nodes]) => [
		nodes,
		(node: NamedNode): void => {
			check(selector as NameSelector, own_name(node))
		},
	])

	return {
		...(Object.fromEntries(named) as Rule.RuleListener),
		[DECLARING_NODES]: (node: Rule.Node): void => {
			for (const variable of context.sourceCode.getDeclaredVariables(node)) {
				check_declared(variable, node, check)
			}
		},
	}
}

export const untyped_naming_rule: Rule.RuleModule = {
	meta: {
		type: 'suggestion',
		schema: OPTIONS_SCHEMA,
		messages: {
			format: '{{label}} name `{{name}}` must match one of the following formats: {{allowed}}',
			prefix:
				'{{label}} name `{{name}}` must match one of the following prefixes, then the format: {{allowed}}',
		},
	},
	create,
}
