import { comment_why_only_plugin } from '#eslint/rules/comment-why-only.js'
import { early_return_one_liner_rule } from '#eslint/rules/early-return-one-liner.js'
import { english_only_prose_plugin } from '#eslint/rules/english-only-prose.js'
import { namespace_object_export_rule } from '#eslint/rules/namespace-object-export.js'
import { no_module_scope_session_language_rule } from '#eslint/rules/no-module-scope-session-language.js'
import { untyped_naming_rule } from '#tools/oxlint/untyped-naming-rule'

const kit_plugin = {
	meta: { name: 'kit' },
	rules: {
		'naming-convention': untyped_naming_rule,
		...comment_why_only_plugin.rules,
		...english_only_prose_plugin.rules,
		'early-return-one-liner': early_return_one_liner_rule,
		'namespace-object-export': namespace_object_export_rule,
		'no-module-scope-session-language': no_module_scope_session_language_rule,
	},
}

// eslint-disable-next-line import/no-default-export -- Oxlint reads a plugin from the default export.
export default kit_plugin
