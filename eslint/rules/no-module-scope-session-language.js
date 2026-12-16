// joshuafolkken/kit#9800: `issue_body_keys.heading` and its siblings read the session language on
// every call. A call at module scope runs once, at import, and freezes the language of that moment
// into a const; a stop hook that loads `.env` after its imports, or the resident hook daemon that
// swaps `process.env` per call, then matches a body in one language against a heading in the other
// and silently reads nothing. A call inside a function runs at use time, in the language of then.
const RULE_MESSAGE =
	'`issue_body_keys.{{name}}` reads the session language: call it inside a function, not at module scope, so it follows a language that changes after import.'

const OBJECT_NAME = 'issue_body_keys'
const LANGUAGE_BOUND = new Set([
	'heading',
	'prefix',
	'key',
	'value',
	'line',
	'size_value',
	'column',
])
const FUNCTION_TYPES = new Set([
	'FunctionDeclaration',
	'FunctionExpression',
	'ArrowFunctionExpression',
])

function is_keys_member(callee) {
	if (callee.type !== 'MemberExpression' || callee.computed) return false

	return callee.object.type === 'Identifier' && callee.object.name === OBJECT_NAME
}

// The member name when `callee` is `issue_body_keys.<language-bound member>`, else ''.
function language_bound_name(callee) {
	if (!is_keys_member(callee)) return ''

	return LANGUAGE_BOUND.has(callee.property.name) ? callee.property.name : ''
}

/** @type {import('eslint').Rule.RuleModule} */
const no_module_scope_session_language_rule = {
	meta: {
		type: 'problem',
		docs: {
			description:
				'Disallow session-language reads at module scope, which freeze the language at import.',
		},
		schema: [],
	},
	create(context) {
		return {
			CallExpression(node) {
				const name = language_bound_name(node.callee)
				if (name === '') return
				const ancestors = context.sourceCode.getAncestors(node)
				if (ancestors.some((ancestor) => FUNCTION_TYPES.has(ancestor.type))) return
				context.report({ node, message: RULE_MESSAGE, data: { name } })
			},
		}
	},
}

export { RULE_MESSAGE, no_module_scope_session_language_rule }
