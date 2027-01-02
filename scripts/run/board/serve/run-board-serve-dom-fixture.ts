import vm from 'node:vm'

// What the served page's suites share (joshuafolkken/kit#9182): a small DOM built from a page module's
// real markup, its inline script run over it in a `vm` — no layout engine, so a suite checks the tree,
// the attributes and what the script hands its ports, never a position.

type Listener = (event: Readonly<Record<string, unknown>>) => void

// A tag — closing or opening, its attributes — or the text between tags. The board's own markup only.
// eslint-disable-next-line sonarjs/super-linear-regex -- read over the page's own short markup alone
const TAG = /<(\/?)([a-z]+)([^>]*)>|([^<]+)/gu
const ATTRIBUTE = /([a-z-]+)(?:="([^"]*)")?/gu
// A class selector and the tag under it, `.name tag`.
const SELECTOR_PARTS = 2
// eslint-disable-next-line unicorn/no-null -- the DOM's own answer for no element
const NO_NODE = null

function ignore(): void {
	// the stub keeps no listener of the window's or the document's own
}

class StubNode {
	readonly tag: string
	readonly attributes = new Map<string, string>()
	readonly children: Array<StubNode> = []
	parent: StubNode | undefined
	readonly listeners = new Map<string, Array<Listener>>()
	readonly classes = new Set<string>()
	// The inline style a script sets, kept as set.
	readonly style: Record<string, string> = {}
	text = ''
	is_focused = false

	constructor(tag: string) {
		this.tag = tag
	}

	get id(): string {
		return this.attributes.get('id') ?? ''
	}

	set id(value: string) {
		this.attributes.set('id', value)
	}

	set type(value: string) {
		this.attributes.set('type', value)
	}

	get hidden(): boolean {
		return this.attributes.has('hidden')
	}

	set hidden(value: boolean) {
		this.flag('hidden', value)
	}

	get disabled(): boolean {
		return this.attributes.has('disabled')
	}

	set disabled(value: boolean) {
		this.flag('disabled', value)
	}

	get dataset(): Record<string, string | undefined> {
		return new Proxy<Record<string, string | undefined>>(
			{},
			{
				get: (_target, key: string) => this.attributes.get(`data-${key}`),
				set: (_target, key: string, value: string) => {
					this.attributes.set(`data-${key}`, value)

					return true
				},
			},
		)
	}

	get classList(): Pick<DOMTokenList, 'add' | 'contains' | 'remove' | 'toggle'> {
		return {
			add: (name: string) => {
				this.classes.add(name)
			},
			remove: (name: string) => {
				this.classes.delete(name)
			},
			toggle: (name: string, is_on = !this.classes.has(name)) => this.toggled(name, is_on),
			contains: (name: string) => this.classes.has(name),
		}
	}

	get textContent(): string {
		return this.text + this.children.map((child) => child.textContent).join('')
	}

	set textContent(value: string) {
		this.text = value
	}

	// The DOM's boolean attribute, set or not.
	flag(name: string, is_on: boolean): void {
		// eslint-disable-next-line sonarjs/no-selector-parameter -- the DOM property's own boolean
		if (is_on) this.attributes.set(name, '')
		else this.attributes.delete(name)
	}

	toggled(name: string, is_on: boolean): boolean {
		if (is_on) this.classes.add(name)
		else this.classes.delete(name)

		return is_on
	}

	setAttribute(name: string, value: string): void {
		this.attributes.set(name, value)
	}

	getAttribute(name: string): string | undefined {
		return this.attributes.get(name)
	}

	append(child: StubNode): void {
		child.parent = this
		this.children.push(child)
	}

	// This node and every node above it, nearest first.
	lineage(): Array<StubNode> {
		return [this, ...(this.parent?.lineage() ?? [])]
	}

	contains(other: StubNode | undefined): boolean {
		return other?.lineage().includes(this) ?? false
	}

	// The DOM's `closest` answers null for none, which the page's script compares against.
	closest(tag: string): StubNode | typeof NO_NODE {
		return this.lineage().find((node) => node.tag === tag) ?? NO_NODE
	}

	all(): Array<StubNode> {
		return [this, ...this.children.flatMap((child) => child.all())]
	}

	// The class selector `.name`, or `.name tag` for the tags under its nodes.
	querySelectorAll(selector: string): Array<StubNode> {
		const [name = '', tag] = selector.replace(/^\./u, '').split(' ', SELECTOR_PARTS)
		const classed = this.all().filter((node) => node.classes.has(name))

		if (tag === undefined) return classed

		return classed.flatMap((node) => node.all().filter((each) => each.tag === tag))
	}

	addEventListener(name: string, listener: Listener): void {
		this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener])
	}

	// The event raised here and bubbled up.
	dispatch(name: string, event: Readonly<Record<string, unknown>>): void {
		const heard = this.lineage().flatMap((node) => node.listeners.get(name) ?? [])

		for (const listener of heard) listener(event)
	}

	getBoundingClientRect(): Readonly<Record<string, number>> {
		return { left: 0, right: 0, top: 0, bottom: 0 }
	}

	scrollIntoView(): void {
		// no layout to scroll
	}

	focus(): void {
		this.is_focused = true
	}
}

function attribute_set(node: StubNode, name: string, value: string): void {
	if (name !== 'class') {
		node.attributes.set(name, value.replaceAll('&quot;', '"').replaceAll('&amp;', '&'))

		return
	}

	for (const each of value.split(' ')) node.classes.add(each)
}

function attributed(node: StubNode, attributes: string): StubNode {
	for (const [, name = '', value = ''] of attributes.matchAll(ATTRIBUTE)) {
		attribute_set(node, name, value)
	}

	return node
}

function child_of(at: StubNode, match: RegExpMatchArray): StubNode {
	// oxlint-disable-next-line no-magic-numbers -- the groups `TAG` captures
	const { 2: tag = '', 3: attributes = '' } = match
	const node = attributed(new StubNode(tag), attributes)

	at.append(node)

	return node
}

function with_text(at: StubNode, text: string): StubNode {
	at.text += text.trim()

	return at
}

// The node a markup token leaves open: its text added, a closing tag's parent, a new tag's own node.
function opened(at: StubNode, match: RegExpMatchArray): StubNode {
	// oxlint-disable-next-line no-magic-numbers -- the groups `TAG` captures
	const { 1: closing, 4: text } = match

	if (text !== undefined) return with_text(at, text)

	return closing === '/' ? (at.parent ?? at) : child_of(at, match)
}

// The markup's elements: tags, attributes and text, nested under one root.
function parsed(html: string): StubNode {
	const root = new StubNode('root')
	let at = root

	for (const match of html.matchAll(TAG)) at = opened(at, match)

	return root
}

function by_id(root: StubNode, id: string): StubNode | undefined {
	return root.all().find((node) => node.id === id)
}

function document_of(root: StubNode, is_full: boolean): object {
	return {
		getElementById: (id: string) => by_id(root, id) ?? NO_NODE,
		createElement: (tag: string) => new StubNode(tag),
		documentElement: new StubNode('html'),
		body: root,
		addEventListener: ignore,
		fullscreenEnabled: is_full,
		fullscreenElement: NO_NODE,
	}
}

// What the page's window offers beside the document: whether full screen is offered, and the browser
// globals a script reads (`window`, `matchMedia`, `location`, …) by name.
interface PageWindow {
	is_full?: boolean | undefined
	globals?: Readonly<Record<string, unknown>> | undefined
}

// `script` — a page module's own inline script — run over the DOM of `html` in `page`'s window; the
// value `global` names read back.
function run_over(
	html: string,
	script: string,
	global: string,
	page: PageWindow = {},
): { root: StubNode; value: unknown } {
	const root = parsed(html)
	const document = document_of(root, page.is_full ?? true)
	const timers = { setTimeout, clearTimeout }
	const context = vm.createContext({
		...timers,
		addEventListener: ignore,
		...page.globals,
		document,
	})

	// eslint-disable-next-line sonarjs/code-eval -- the board's own page script, run as a browser would
	vm.runInContext(`${script}; this.${global} = ${global}`, context)

	// eslint-disable-next-line sonarjs/code-eval -- reads back the global the script made
	return { root, value: vm.runInContext(global, context) }
}

function tap(node: StubNode | undefined): void {
	node?.dispatch('click', { target: node, detail: 1 })
}

const run_board_serve_dom_fixture = { by_id, parsed, run_over, tap }

export { run_board_serve_dom_fixture, StubNode }
