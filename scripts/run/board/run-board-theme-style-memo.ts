// What a theme frame works out per cell, though most cells share it, every frame: a role's SGR
// (`run-board-theme-host-frame.ts` → `role_style`), a wash color stepped (`stepped`) and a cell's
// style id (`run-board-theme-host-cells.ts`). Each is worked out once and kept here, so a frame of
// 8,000 cells builds strings for the few dozen styles it uses, not for every cell. Every memo is
// bounded: past `LIMIT` entries it starts afresh, so a theme that makes ever-new values holds no more.

const LIMIT = 4096
// How many values every memo has worked out, and how many times one was looked up, so far: a guard
// counts the style work a frame does by them.
const counted = { made: 0, looked: 0 }

interface Memo<V> {
	values: Map<string, V>
	limit: number
	// Whether its work is a cell's style work, counted for the guard: a color parsed for a wash is not.
	is_counted: boolean
}

function memo_of<V>(limit = LIMIT, is_counted = true): Memo<V> {
	return { values: new Map(), limit, is_counted }
}

function count(memo: Memo<unknown>, key: 'made' | 'looked'): void {
	if (memo.is_counted) counted[key] += 1
}

// The value kept under `key`, made by `make` the first time.
function kept<V>(memo: Memo<V>, key: string, make: () => V): V {
	const known = memo.values.get(key)

	count(memo, 'looked')
	if (known !== undefined) return known
	if (memo.values.size >= memo.limit) memo.values.clear()
	count(memo, 'made')
	const value = make()

	memo.values.set(key, value)

	return value
}

// One memo per owner — a theme's colors — dropped with it.
function owned_of<V>(): (owner: object) => Memo<V> {
	const memos = new WeakMap<object, Memo<V>>()

	return (owner) => {
		const known = memos.get(owner)

		if (known !== undefined) return known
		const memo = memo_of<V>()

		memos.set(owner, memo)

		return memo
	}
}

function made(): number {
	return counted.made
}

function looked(): number {
	return counted.looked
}

const run_board_theme_style_memo = { LIMIT, kept, looked, made, memo_of, owned_of }

export { run_board_theme_style_memo, type Memo }
