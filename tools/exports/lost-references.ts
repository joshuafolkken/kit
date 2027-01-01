import { readFileSync } from 'node:fs'
import ts from '@typescript/typescript6'
import { namespace_members } from './namespace-members'

const PARSABLE_SOURCE = /\.[cm]?[jt]sx?$/u
const PATH_SEPARATOR = '.'

// **The names a changed file stopped reading** (joshuafolkken/kit#9980). A file the change leaves
// untouched can gain an unused namespace member only where a changed file dropped its reference to
// it — the tree before the change passed the whole-program scan — so an import joins the scoped scan
// only when it declares one of these names. Every access is kept as its path (`ns.member`,
// `ns['member']`, a bare `ns` passed whole), so a dropped `ns.output` is lost even while a local
// `output` stays. Import declarations are skipped: an import that stays would otherwise hide the loss
// of the only escape of its binding.

function is_parsable(file: string): boolean {
	return PARSABLE_SOURCE.test(file)
}

interface AccessStep {
	left: ts.Expression
	name: string
}

function access_step(node: ts.Node): AccessStep | undefined {
	if (ts.isPropertyAccessExpression(node)) return { left: node.expression, name: node.name.text }
	if (!ts.isElementAccessExpression(node)) return undefined
	const argument = node.argumentExpression

	return ts.isStringLiteralLike(argument)
		? { left: node.expression, name: argument.text }
		: undefined
}

function path_of(node: ts.Node): string | undefined {
	if (ts.isIdentifier(node)) return node.text
	const step = access_step(node)
	if (step === undefined) return undefined

	return `${path_of(step.left) ?? ''}${PATH_SEPARATOR}${step.name}`
}

// A node inside an access chain is read through the chain's outermost path, never on its own.
function collect(node: ts.Node, paths: Set<string>): void {
	if (ts.isImportDeclaration(node)) return
	const access = path_of(node.parent) === undefined ? path_of(node) : undefined

	if (access !== undefined) paths.add(access)
	ts.forEachChild(node, (child) => {
		collect(child, paths)
	})
}

function parsed(file: string, text: string): ts.SourceFile {
	return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
}

function access_paths(source: ts.SourceFile): Set<string> {
	const paths = new Set<string>()

	ts.forEachChild(source, (child) => {
		collect(child, paths)
	})

	return paths
}

function import_specifiers(statement: ts.Statement): ReadonlyArray<ts.ImportSpecifier> {
	if (!ts.isImportDeclaration(statement)) return []
	const bindings = statement.importClause?.namedBindings

	return bindings !== undefined && ts.isNamedImports(bindings) ? bindings.elements : []
}

function export_specifiers(statement: ts.Statement): ReadonlyArray<ts.ExportSpecifier> {
	if (!ts.isExportDeclaration(statement)) return []
	const clause = statement.exportClause

	return clause !== undefined && ts.isNamedExports(clause) ? clause.elements : []
}

function specifiers_of(
	statement: ts.Statement,
): ReadonlyArray<ts.ImportSpecifier | ts.ExportSpecifier> {
	return [...import_specifiers(statement), ...export_specifiers(statement)]
}

// Both names of every renaming import and export specifier (`{ spare as s }`), so a name lost under
// one is matched under the other.
function renamed_pairs(source: ts.SourceFile): Array<[string, string]> {
	return source.statements
		.flatMap((statement) => specifiers_of(statement))
		.flatMap((specifier) => {
			const original = specifier.propertyName?.text

			return original === undefined ? [] : [[original, specifier.name.text] as [string, string]]
		})
}

function with_renamed(names: Set<string>, source: ts.SourceFile): ReadonlySet<string> {
	for (const [original, alias] of renamed_pairs(source)) {
		if (names.has(alias)) names.add(original)
	}

	return names
}

// Every name on an access path the file had before and no longer has, with the name it was imported
// under where the file renamed it.
function lost_names(file: string, before: string, after: string): ReadonlySet<string> {
	const kept = access_paths(parsed(file, after))
	const source = parsed(file, before)
	const lost = [...access_paths(source)].filter((access) => !kept.has(access))
	const names = lost.flatMap((access) => access.split(PATH_SEPARATOR)).filter(Boolean)

	return with_renamed(new Set(names), source)
}

function read_text(file: string): string {
	try {
		return readFileSync(file, 'utf8')
	} catch {
		return ''
	}
}

// A name lost under the alias a file exports its namespace as (`export { spare as tools }`) also
// matches the namespace's own name.
function declares_any(file: string, names: ReadonlySet<string>): boolean {
	if (names.size === 0) return false
	const source = parsed(file, read_text(file))
	const wanted = with_renamed(new Set(names), source)
	const members = namespace_members.collect_namespaces(source).flatMap((found) => found.members)

	return members.some((found) => wanted.has(found.namespace) || wanted.has(found.member))
}

const lost_references = { is_parsable, lost_names, declares_any, read_text }

export { lost_references }
