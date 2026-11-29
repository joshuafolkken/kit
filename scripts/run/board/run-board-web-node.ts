// joshuafolkken/kit#9182: what stands for two more of Node's modules where the board's view is bundled
// for a browser (`scripts/build/build-board-web.ts`), each as little as the view asks of it.
//
// `node:tty` — `run-board-paint.ts` asks `WriteStream.prototype.getColorDepth()` how many colours the
// terminal draws: a browser's terminal draws 24-bit colour.
//
// `buffer` — the cache the theme's restyle keeps (`@cacheable/memory`) asks `Buffer.isBuffer` of what
// it clones: nothing in a browser is one.

const RGB_COLOR_DEPTH = 24

// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- stands for Node's class, read through its prototype
class WriteStream {
	// eslint-disable-next-line @typescript-eslint/class-methods-use-this, @typescript-eslint/naming-convention -- Node's method, by Node's name
	getColorDepth(): number {
		return RGB_COLOR_DEPTH
	}
}

// eslint-disable-next-line @typescript-eslint/naming-convention -- Node's module export, by Node's name
const Buffer = {
	isBuffer: (): boolean => false,
}

export { Buffer, WriteStream }
