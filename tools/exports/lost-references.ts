import { readFileSync } from 'node:fs'
import ts from 'typescript'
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

function access_paths(file: string, text: string): Set<string> {
	const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
	const paths = new Set<string>()

	ts.forEachChild(source, (child) => {
		collect(child, paths)
	})

	return paths
}

// Every name on an access path the file had before and no longer has.
function lost_names(file: string, before: string, after: string): ReadonlySet<string> {
	const kept = access_paths(file, after)
	const lost = [...access_paths(file, before)].filter((access) => !kept.has(access))

	return new Set(lost.flatMap((access) => access.split(PATH_SEPARATOR)).filter(Boolean))
}

function read_text(file: string): string {
	try {
		return readFileSync(file, 'utf8')
	} catch {
		return ''
	}
}

function declares_any(file: string, names: ReadonlySet<string>): boolean {
	if (names.size === 0) return false
	const source = ts.createSourceFile(file, read_text(file), ts.ScriptTarget.Latest, true)
	const members = namespace_members.collect_namespaces(source).flatMap((found) => found.members)

	return members.some((found) => names.has(found.namespace) || names.has(found.member))
}

const lost_references = { is_parsable, lost_names, declares_any, read_text }

export { lost_references }
