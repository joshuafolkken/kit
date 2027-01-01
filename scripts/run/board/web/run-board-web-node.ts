// joshuafolkken/kit#9182: what stands for `node:tty` where the board's view is bundled for a browser
// (`scripts/build/build-board-web.ts`), as little as the view asks of it: `run-board-paint.ts` asks
// `WriteStream.prototype.getColorDepth()` how many colours the terminal draws, and a browser's terminal
// draws 24-bit colour.

const RGB_COLOR_DEPTH = 24

class WriteStream {
	/* oxlint-disable kit/naming-convention */
	// eslint-disable-next-line @typescript-eslint/naming-convention -- Node's method, by Node's name
	getColorDepth(): number {
		return RGB_COLOR_DEPTH
	}
	/* oxlint-enable kit/naming-convention */
}

export { WriteStream }
