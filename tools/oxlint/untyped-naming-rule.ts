import type { Rule } from 'eslint'
import ts from 'typescript-eslint'

interface NamingPlugin {
	rules: Record<'naming-convention', Rule.RuleModule>
}

// typescript-eslint publishes its plugin's type without the rules.
const rule = (ts.plugin as unknown as NamingPlugin).rules['naming-convention']

// Oxlint hands a plugin empty parser services, and typescript-eslint throws without its two node
// maps. A selector that names no `types` never reads them, so empty maps are enough.
const NO_TYPE_PROGRAM = { esTreeNodeToTSNodeMap: new Map(), tsNodeToESTreeNodeMap: new Map() }

function create(context: Rule.RuleContext): Rule.RuleListener {
	const source_code: unknown = Object.create(context.sourceCode, {
		parserServices: { value: NO_TYPE_PROGRAM },
	})
	const untyped: unknown = Object.create(context, { sourceCode: { value: source_code } })

	return rule.create(untyped as Rule.RuleContext)
}

export const untyped_naming_rule: Rule.RuleModule = { ...rule, create }
