import { describe, expect, it } from 'vitest'
import { held_type, type SyntaxNode } from './held-type'

// The reading over real source is pinned through the rule that uses it (`untyped-naming-rule.test.ts`).

const NAME: SyntaxNode = { type: 'Identifier', name: 'ready' }
const ONE: SyntaxNode = { type: 'Literal', value: 1 }
const TRUE: SyntaxNode = { type: 'Literal', value: true }
const CALL: SyntaxNode = { type: 'CallExpression' }

function declared(init: SyntaxNode, annotation?: SyntaxNode): SyntaxNode {
	const id = annotation
		? { ...NAME, typeAnnotation: { type: 'TSTypeAnnotation', typeAnnotation: annotation } }
		: NAME

	return { type: 'VariableDeclarator', id, init }
}

describe('held_type.of_declarator', () => {
	it.each([
		['a literal', declared(ONE), 'number'],
		[
			'a negated literal',
			declared({ type: 'UnaryExpression', operator: '-', argument: ONE }),
			'number',
		],
		['an annotation over a call', declared(CALL, { type: 'TSBooleanKeyword' }), 'boolean'],
		['the annotation before the value', declared(ONE, { type: 'TSStringKeyword' }), 'string'],
		[
			'two parts that agree',
			declared({ type: 'LogicalExpression', left: TRUE, right: TRUE }),
			'boolean',
		],
	])('reads %s', (_label, node, held) => {
		expect(held_type.of_declarator(node)).toBe(held)
	})

	it.each([
		['a call', declared(CALL)],
		['a name of another type', declared(ONE, { type: 'TSTypeReference' })],
		['two parts that differ', declared({ type: 'LogicalExpression', left: TRUE, right: ONE })],
		['a declaration with no value', { type: 'VariableDeclarator', id: NAME }],
		[
			'a destructured name',
			{ type: 'VariableDeclarator', id: { type: 'ObjectPattern' }, init: ONE },
		],
		['a node that is no variable', { type: 'FunctionDeclaration', id: NAME }],
	])('reads %s as unknown', (_label, node) => {
		expect(held_type.of_declarator(node)).toBeUndefined()
	})
})
