import type ts from '@typescript/typescript6'
import {
	test_symbol_bindings,
	type BindingFacts,
	type Resolve,
	type TypeScript,
} from './test-symbol-bindings'
import { test_symbol_mocks } from './test-symbol-mocks'

// One file read syntactically for the symbol-level test selection (`test-symbol-users.ts`): its
// top-level declarations with their line spans and the names each references, the members of its
// object literals, the runtime imports and exports binding names across files, and the modules its
// `vi.mock` calls replace whole. A load-time statement is one more declaration, named `<load>` and its
// first line.

const LOAD = '<load>'
const SEPARATOR = '::'
const { EVERY, DEFAULT_EXPORT } = test_symbol_bindings

interface Declaration {
	start: number
	end: number
	references: Set<string>
}

// `aliases`: each destructured local name and the `x.member` it binds, so `a.k` of `const { a } = x`
// reads `x.a.k`.
interface FileFacts extends BindingFacts {
	declarations: Map<string, Declaration>
	members: Map<string, Map<string, string>>
	aliases: Map<string, string>
	mocks: Set<string>
}

interface Reader {
	typescript: TypeScript
	resolve: Resolve
	file: string
	source: ts.SourceFile
	facts: FileFacts
}

function key_of(file: string, name: string): string {
	return `${file}${SEPARATOR}${name}`
}

function file_of(key: string): string {
	return key.slice(0, key.lastIndexOf(SEPARATOR))
}

function name_of(key: string): string {
	return key.slice(key.lastIndexOf(SEPARATOR) + SEPARATOR.length)
}

function line_of(reader: Reader, position: number): number {
	return reader.source.getLineAndCharacterOfPosition(position).line + 1
}

// A property name is no reference, and `a.b` is recorded whole by its access.
function is_reference(typescript: TypeScript, node: ts.Identifier): boolean {
	const { parent } = node
	if (typescript.isPropertyAccessExpression(parent)) return false

	return !typescript.isPropertyAssignment(parent) || parent.name !== node
}

// `a`, `a.b`, `a.b.c` — a name and the members read through it — or none for any other expression.
function chain_text(typescript: TypeScript, node: ts.Expression): string | undefined {
	if (typescript.isIdentifier(node)) return node.text
	if (!typescript.isPropertyAccessExpression(node)) return undefined
	const head = chain_text(typescript, node.expression)

	return head === undefined ? undefined : `${head}.${node.name.text}`
}

function is_inner_access(typescript: TypeScript, node: ts.PropertyAccessExpression): boolean {
	const { parent } = node

	return typescript.isPropertyAccessExpression(parent) && parent.expression === node
}

// **`a.b.c` is recorded whole** (joshuafolkken/kit#9612), the member path read to its end: recorded as
// `a.b`, a new row of the table `b` reached every reader of any of its rows.
function access_reference(
	typescript: TypeScript,
	node: ts.PropertyAccessExpression,
): string | undefined {
	return is_inner_access(typescript, node) ? undefined : chain_text(typescript, node)
}

function name_reference(typescript: TypeScript, node: ts.Node): string | undefined {
	if (typescript.isPropertyAccessExpression(node)) return access_reference(typescript, node)

	return typescript.isIdentifier(node) && is_reference(typescript, node) ? node.text : undefined
}

function import_specifier(typescript: TypeScript, node: ts.Node): string | undefined {
	if (!typescript.isCallExpression(node)) return undefined
	const [specifier] = node.arguments
	if (node.expression.kind !== typescript.SyntaxKind.ImportKeyword) return undefined

	return specifier !== undefined && typescript.isStringLiteral(specifier)
		? specifier.text
		: undefined
}

// `import('./x')` of a project module uses every export of it.
function dynamic_reference(reader: Reader, node: ts.Node): string | undefined {
	const specifier = import_specifier(reader.typescript, node)
	const module = specifier === undefined ? undefined : reader.resolve(specifier, reader.file)
	if (module === undefined) return undefined

	reader.facts.modules.add(module)

	return key_of(module, EVERY)
}

function collect_references(reader: Reader, node: ts.Node, references: Set<string>): void {
	const reference = name_reference(reader.typescript, node) ?? dynamic_reference(reader, node)

	if (reference !== undefined) references.add(reference)
	reader.typescript.forEachChild(node, (child) => {
		collect_references(reader, child, references)
	})
}

function record(reader: Reader, name: string, node: ts.Node, references: Set<string>): void {
	reader.facts.declarations.set(name, {
		start: line_of(reader, node.getStart(reader.source)),
		end: line_of(reader, node.getEnd()),
		references,
	})
}

function declare(reader: Reader, name: string, node: ts.Node): void {
	const references = new Set<string>()

	collect_references(reader, node, references)
	record(reader, name, node, references)
}

function named_declaration(
	typescript: TypeScript,
	statement: ts.Statement,
): ts.Identifier | undefined {
	if (typescript.isFunctionDeclaration(statement) || typescript.isClassDeclaration(statement)) {
		return statement.name
	}

	return typescript.isEnumDeclaration(statement) ? statement.name : undefined
}

// **Every name a binding declares** (joshuafolkken/kit#8570): `const { a, b: [c] } = x` declares `a` and
// `c`, so a function calling `a` uses `x` — read as one load-time statement, the chain stopped at it.
function binding_names(typescript: TypeScript, name: ts.BindingName): Array<string> {
	if (typescript.isIdentifier(name)) return [name.text]

	return name.elements.flatMap((element) =>
		typescript.isBindingElement(element) ? binding_names(typescript, element.name) : [],
	)
}

function declared_names(typescript: TypeScript, statement: ts.Statement): Array<string> {
	if (typescript.isVariableStatement(statement)) {
		return statement.declarationList.declarations.flatMap((item) =>
			binding_names(typescript, item.name),
		)
	}

	const name = named_declaration(typescript, statement)

	return name === undefined ? [] : [name.text]
}

function property_name(typescript: TypeScript, name: ts.PropertyName): string | undefined {
	return typescript.isIdentifier(name) || typescript.isStringLiteral(name) ? name.text : undefined
}

function is_plain(element: ts.BindingElement): boolean {
	return element.dotDotDotToken === undefined && element.initializer === undefined
}

// The local name an element binds and the `x.member` it reads — `a` → `x.a` of `{ a }`, `c` → `x.b` of
// `{ b: c }` — or none for a nested, rest or defaulted element, which keeps using the whole object.
function bound_member(
	typescript: TypeScript,
	object: string,
	element: ts.BindingElement,
): Array<[string, string]> {
	const { name, propertyName: property } = element

	if (!is_plain(element) || !typescript.isIdentifier(name)) return []

	const member = property === undefined ? name.text : property_name(typescript, property)

	return member === undefined ? [] : [[name.text, `${object}.${member}`]]
}

function destructured_pairs(
	typescript: TypeScript,
	item: ts.VariableDeclaration,
): Array<[string, string]> {
	const { name, initializer } = item
	const object = initializer === undefined ? undefined : chain_text(typescript, initializer)

	if (object === undefined || !typescript.isObjectBindingPattern(name)) return []

	return name.elements.flatMap((element) => bound_member(typescript, object, element))
}

// **A destructured name uses its member alone** (joshuafolkken/kit#9609): `const { a, b: c } = x` binds
// `a` to `x.a` and `c` to `x.b`, as `x.a` read in place would — read as the whole `x`, a new row of
// another member reached every reader of `a`. Each local name maps to the `x.member` it references;
// `x` may itself be a member path, `x.y` (joshuafolkken/kit#9612).
function destructured_members(
	typescript: TypeScript,
	statement: ts.Statement,
): Map<string, string> {
	if (!typescript.isVariableStatement(statement)) return new Map()

	return new Map(
		statement.declarationList.declarations.flatMap((item) => destructured_pairs(typescript, item)),
	)
}

// `{ a, b: c, d: 'x' }`: the member `a` is the local `a`, `b` the local `c`, and `d` — any other value —
// a declaration of its own, `<object>.d`, so a table read item by item (`EVENT_KIND.x`) reaches only
// the readers of the item that changed (joshuafolkken/kit#7979).
function member_of(
	reader: Reader,
	object: string,
	property: ts.ObjectLiteralElementLike,
): Array<[string, string]> {
	const { typescript } = reader

	if (typescript.isShorthandPropertyAssignment(property)) {
		return [[property.name.text, property.name.text]]
	}

	if (!typescript.isPropertyAssignment(property)) return []
	const name = property_name(typescript, property.name)
	if (name === undefined) return []
	if (typescript.isIdentifier(property.initializer)) return [[name, property.initializer.text]]
	declare(reader, `${object}.${name}`, property)

	return [[name, `${object}.${name}`]]
}

// `{ … } as const`, `{ … } satisfies T` and `({ … })` are read as the object literal inside
// (joshuafolkken/kit#9612): as an opaque expression, a new row of a `const` table reached every reader of
// the whole table.
function unwrapped(typescript: TypeScript, node: ts.Expression): ts.Expression {
	const is_wrapper =
		typescript.isAsExpression(node) ||
		typescript.isSatisfiesExpression(node) ||
		typescript.isParenthesizedExpression(node)

	return is_wrapper ? unwrapped(typescript, node.expression) : node
}

function object_of(
	typescript: TypeScript,
	item: ts.VariableDeclaration,
): ts.ObjectLiteralExpression | undefined {
	const { initializer } = item
	const inner = initializer === undefined ? undefined : unwrapped(typescript, initializer)

	return inner !== undefined && typescript.isObjectLiteralExpression(inner) ? inner : undefined
}

function read_members(reader: Reader, statement: ts.VariableStatement): void {
	const { typescript } = reader

	for (const item of statement.declarationList.declarations) {
		const object = object_of(typescript, item)
		if (object === undefined || !typescript.isIdentifier(item.name)) continue
		const { text } = item.name
		const members = object.properties.flatMap((property) => member_of(reader, text, property))

		reader.facts.members.set(text, new Map(members))
	}
}

function has_modifier(typescript: TypeScript, node: ts.Node, kind: ts.SyntaxKind): boolean {
	const modifiers = typescript.canHaveModifiers(node) ? typescript.getModifiers(node) : undefined

	return modifiers?.some((modifier) => modifier.kind === kind) ?? false
}

// The name a declaration is exported as — `export default function f` exports `f` as `default` — or
// none for a declaration not exported.
function export_name(
	typescript: TypeScript,
	statement: ts.Statement,
	name: string,
): string | undefined {
	const kinds = typescript.SyntaxKind
	if (!has_modifier(typescript, statement, kinds.ExportKeyword)) return undefined

	return has_modifier(typescript, statement, kinds.DefaultKeyword) ? DEFAULT_EXPORT : name
}

// A destructured name references its member alone; any other declaration what its statement names.
function declare_name(
	reader: Reader,
	statement: ts.Statement,
	name: string,
	member: string | undefined,
): void {
	if (member === undefined) {
		declare(reader, name, statement)

		return
	}

	record(reader, name, statement, new Set([member]))
	reader.facts.aliases.set(name, member)
}

function read_declaration(reader: Reader, statement: ts.Statement, names: Array<string>): void {
	const members = destructured_members(reader.typescript, statement)

	for (const name of names) {
		const exported = export_name(reader.typescript, statement, name)

		declare_name(reader, statement, name, members.get(name))
		if (exported !== undefined) reader.facts.exports.set(exported, name)
	}

	if (reader.typescript.isVariableStatement(statement)) read_members(reader, statement)
}

function is_type_only(typescript: TypeScript, statement: ts.Statement): boolean {
	return (
		typescript.isInterfaceDeclaration(statement) || typescript.isTypeAliasDeclaration(statement)
	)
}

// `vi.mock('./x')` replacing `x` whole keeps the test from running on a change to `x`; one keeping
// the original (`importOriginal`) uses every export of `x` (joshuafolkken/kit#7980).
function read_mock(reader: Reader, statement: ts.Statement, name: string): void {
	const mock = test_symbol_mocks.mock_of(reader.typescript, statement)
	if (mock === undefined) return
	const module = reader.resolve(mock.specifier, reader.file)

	if (module === undefined) return
	if (mock.is_partial) reader.facts.declarations.get(name)?.references.add(key_of(module, EVERY))
	else reader.facts.mocks.add(module)
}

// `export default <expression>` is the declaration `default`.
function read_load(reader: Reader, statement: ts.Statement): void {
	const line = line_of(reader, statement.getStart(reader.source))
	const is_default = reader.typescript.isExportAssignment(statement) && !statement.isExportEquals
	const name = is_default ? DEFAULT_EXPORT : `${LOAD}${String(line)}`

	declare(reader, name, statement)
	if (is_default) reader.facts.exports.set(DEFAULT_EXPORT, DEFAULT_EXPORT)
	read_mock(reader, statement, name)
}

function read_statement(reader: Reader, statement: ts.Statement): void {
	const { typescript } = reader
	const names = declared_names(typescript, statement)

	if (typescript.isImportDeclaration(statement) || typescript.isExportDeclaration(statement)) {
		test_symbol_bindings.read_binding(reader, statement)
	} else if (names.length > 0) read_declaration(reader, statement, names)
	else if (!is_type_only(typescript, statement)) read_load(reader, statement)
}

function empty_facts(): FileFacts {
	return {
		declarations: new Map(),
		members: new Map(),
		aliases: new Map(),
		exports: new Map(),
		imports: new Map(),
		reexports: [],
		spans: [],
		modules: new Set(),
		mocks: new Set(),
	}
}

function read_file(
	typescript: TypeScript,
	resolve: Resolve,
	file: string,
	text: string,
): FileFacts {
	const source = typescript.createSourceFile(file, text, typescript.ScriptTarget.Latest, true)
	const reader: Reader = { typescript, resolve, file, source, facts: empty_facts() }

	for (const statement of source.statements) read_statement(reader, statement)

	return reader.facts
}

const test_symbol_facts = {
	DEFAULT_EXPORT,
	EVERY,
	LOAD,
	SEPARATOR,
	empty_facts,
	key_of,
	file_of,
	name_of,
	read_file,
}

export type { FileFacts }
export { test_symbol_facts }
