// What a declared variable holds, as far as its declaration alone says: its annotation, or a literal,
// comparison or negation it starts from. Anything a type checker would have to resolve — a call, a
// reference to another name, a member access — reads as unknown.

type HeldType = 'boolean' | 'string' | 'number' | 'array'

// The members read here of nodes ESTree does not describe.
interface SyntaxNode {
	type: string
	name?: unknown
	value?: unknown
	operator?: string
	id?: SyntaxNode
	init?: SyntaxNode | null
	typeAnnotation?: SyntaxNode
	typeName?: SyntaxNode
	literal?: SyntaxNode
	types?: ReadonlyArray<SyntaxNode>
	expression?: SyntaxNode
	argument?: SyntaxNode
	left?: SyntaxNode
	right?: SyntaxNode
	consequent?: SyntaxNode
	alternate?: SyntaxNode
}

type Parts = ReadonlyArray<SyntaxNode | null | undefined>

const COMPARISON = /^(?:[!=]==?|[<>]=?|in|instanceof)$/u
const ARRAY_NAME = /^(?:Readonly)?Array$/u
const CONST_NAME = /^const$/u
const NULLISH = new Set(['TSNullKeyword', 'TSUndefinedKeyword'])
const LITERAL_TYPES: Partial<Record<string, HeldType>> = {
	boolean: 'boolean',
	string: 'string',
	number: 'number',
}

function is_named(node: SyntaxNode | undefined, pattern: RegExp): boolean {
	return typeof node?.name === 'string' && pattern.test(node.name)
}

// The nodes that say their type themselves.
const OWN_TYPES: Record<string, (node: SyntaxNode) => HeldType | undefined> = {
	TSBooleanKeyword: () => 'boolean',
	TSStringKeyword: () => 'string',
	TSNumberKeyword: () => 'number',
	TSArrayType: () => 'array',
	TSTupleType: () => 'array',
	TSTypeReference: (node) => (is_named(node.typeName, ARRAY_NAME) ? 'array' : undefined),
	Literal: (node) => LITERAL_TYPES[typeof node.value],
	TemplateLiteral: () => 'string',
	ArrayExpression: () => 'array',
	UnaryExpression: (node) => (node.operator === '!' ? 'boolean' : undefined),
	BinaryExpression: (node) => (COMPARISON.test(node.operator ?? '') ? 'boolean' : undefined),
}

// The nodes that hold what their parts hold, where those agree.
const PARTS: Record<string, (node: SyntaxNode) => Parts> = {
	TSTypeOperator: (node) => (node.operator === 'readonly' ? [node.typeAnnotation] : []),
	TSLiteralType: (node) => [node.literal],
	TSUnionType: (node) => (node.types ?? []).filter((member) => !NULLISH.has(member.type)),
	UnaryExpression: (node) => (node.operator === '-' ? [node.argument] : []),
	LogicalExpression: (node) => [node.left, node.right],
	ConditionalExpression: (node) => [node.consequent, node.alternate],
	TSAsExpression: (node) =>
		is_named(node.typeAnnotation?.typeName, CONST_NAME) ? [node.expression] : [node.typeAnnotation],
	TSSatisfiesExpression: (node) => [node.expression],
}

function parts_of(node: SyntaxNode): Parts {
	return PARTS[node.type]?.(node) ?? []
}

function read(node: SyntaxNode | null | undefined): HeldType | undefined {
	if (!node) return undefined
	const own = OWN_TYPES[node.type]?.(node)
	if (own !== undefined) return own
	const [first, ...rest] = parts_of(node).map((part) => read(part))

	return rest.every((held) => held === first) ? first : undefined
}

// A destructured name holds a part of what it starts from, so only a plain one is read.
function of_declarator({ type, id, init }: SyntaxNode): HeldType | undefined {
	if (type !== 'VariableDeclarator' || id?.type !== 'Identifier') return undefined

	return read(id.typeAnnotation ? id.typeAnnotation.typeAnnotation : init)
}

const held_type = { of_declarator }

export type { HeldType, SyntaxNode }
export { held_type }
