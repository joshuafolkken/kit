const SVELTEKIT_HTTP_METHODS_PATTERN = '^(GET|POST|PUT|DELETE|PATCH|OPTIONS|HEAD)$'
const SVELTEKIT_PAGE_OPTIONS_PATTERN = '^(ssr|csr|prerender|trailingSlash)$'

// A `types` selector asks the type checker under typed ESLint. Kit's own lint runs under Oxlint without
// one and applies it where the declaration shows the type: an annotation, a literal, a comparison or a
// negation. What a call, another name, a member, arithmetic or a destructured part holds is unchecked.
const naming_convention_rules = {
	'@typescript-eslint/naming-convention': [
		'error',
		// 変数は snake_case
		{
			selector: 'variable',
			format: ['snake_case'],
			leadingUnderscore: 'allow',
			trailingUnderscore: 'forbid',
		},
		// エクスポートされる名前空間オブジェクトや関数定数はデフォルトで snake_case
		{
			selector: 'variable',
			modifiers: ['const', 'exported'],
			format: ['snake_case', 'UPPER_CASE'],
		},
		// エクスポートされる定数（プリミティブ値）は UPPER_CASE
		{
			selector: 'variable',
			modifiers: ['const', 'exported'],
			types: ['boolean', 'string', 'number', 'array'],
			format: ['UPPER_CASE'],
		},
		// SvelteKit のページオプション予約語エクスポート（ssr/csr/prerender/trailingSlash）は
		// 名前が SvelteKit 側で固定されているため camelCase を許可（HTTP メソッドの filter と同じ方式）
		{
			selector: 'variable',
			modifiers: ['const', 'exported'],
			filter: { regex: SVELTEKIT_PAGE_OPTIONS_PATTERN, match: true },
			format: ['camelCase'],
		},
		// ローカルの定数（const）は UPPER_CASE または snake_case を許容
		{
			selector: 'variable',
			modifiers: ['const'],
			format: ['UPPER_CASE', 'snake_case'],
			leadingUnderscore: 'allow',
		},
		// boolean 変数は is_, has_, should_ などで始める
		{
			selector: 'variable',
			types: ['boolean'],
			format: ['snake_case'],
			prefix: ['is_', 'has_', 'should_', 'can_', 'will_', 'did_'],
		},
		// 関数は snake_case
		{
			selector: 'function',
			format: ['snake_case'],
			leadingUnderscore: 'allow',
		},
		// パラメータは snake_case
		{
			selector: 'parameter',
			format: ['snake_case'],
			leadingUnderscore: 'allow',
			trailingUnderscore: 'allow',
		},
		// クラス、インターフェース、型エイリアス、Enum は PascalCase
		{
			selector: 'typeLike',
			format: ['PascalCase'],
		},
		// Enum メンバーは UPPER_CASE
		{
			selector: 'enumMember',
			format: ['UPPER_CASE'],
		},
		// クラスのプロパティは snake_case
		{
			selector: 'classProperty',
			format: ['snake_case'],
			leadingUnderscore: 'allow',
		},
		// クラスのメソッドは snake_case
		{
			selector: 'classMethod',
			format: ['snake_case'],
			leadingUnderscore: 'allow',
		},
		// SvelteKit ルートハンドラーの HTTP メソッドエクスポートは UPPER_CASE を許可
		{
			selector: 'function',
			modifiers: ['exported'],
			filter: { regex: SVELTEKIT_HTTP_METHODS_PATTERN, match: true },
			format: ['UPPER_CASE'],
		},
		// オブジェクトリテラルのプロパティは snake_case（外部APIとの互換性のため例外を許可）
		{
			selector: 'objectLiteralProperty',
			format: ['snake_case', 'UPPER_CASE', 'camelCase', 'PascalCase'],
			leadingUnderscore: 'allow',
			filter: {
				// 一般的な HTTP ヘッダー名のパターンのみ許可
				regex:
					'^(Content-Type|Accept|Accept-Language|Authorization|Cache-Control|Connection|Cookie|Host|Origin|Referer|User-Agent|X-[A-Za-z-]+|x[a-z]-[a-z-]+|[a-z-/]+|redirectTo|emailRedirectTo)$',
				match: false,
			},
		},
		// 型プロパティは snake_case（外部 DOM/API オブジェクトをモデル化する camelCase も許可）
		{
			selector: 'typeProperty',
			format: ['snake_case', 'camelCase'],
		},
	],
}

// typescript-eslint's rule for a run without a type program, where a `types` selector refuses to load.
// The boolean prefix and the `UPPER_CASE` of an exported primitive are left to the lint of the gate.
const [severity, ...selectors] = naming_convention_rules['@typescript-eslint/naming-convention']

const untyped_naming_convention = [
	severity,
	...selectors.filter((selector) => !('types' in selector)),
]

export { naming_convention_rules, untyped_naming_convention }
