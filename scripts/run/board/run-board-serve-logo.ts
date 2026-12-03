// joshuafolkken/kit#9182: the logo a served board's splash shows (`run-board-serve-splash.ts`), as
// inline SVG. A copy of the site's logo asset — six rectangles drawing a J and an F under a black
// outline — so a change of the logo has two homes: there and here.
//
// As copied but for what inlining asks: the filter's id is this page's own, so it meets no other id;
// the fixed width and height are left to the page's CSS; and it carries no name of its own, the
// splash around it being what is named.
//
// joshuafolkken/kit#9349: the rectangles are this file's one copy of the mark — the splash's SVG, the
// favicon and the installed app's icons (`run-board-serve-icons.ts`) are all drawn from `RECTS`.

interface Rect {
	x: number
	y: number
	width: number
	height: number
}

// The box the artwork is drawn in, its top-left corner, and the part of its height the white mark
// fills: the mark runs from 2 of the box's 59 units below its top to 2 above its foot.
const BOX = { width: 45, height: 59 }
const ORIGIN = { x: 20, y: 18 }
const MARK = { height: 55, foot_margin: 2 }

// The J, then the F, in the box's units.
const RECTS: ReadonlyArray<Rect> = [
	{ x: 20, y: 20, width: 8, height: 50 },
	{ x: 20, y: 20, width: 20, height: 8 },
	{ x: 20, y: 62, width: 12, height: 8 },
	{ x: 40, y: 20, width: 8, height: 55 },
	{ x: 40, y: 20, width: 25, height: 8 },
	{ x: 40, y: 45, width: 20, height: 8 },
]

// The mark's rectangles as SVG, white.
function rects_svg(): string {
	return RECTS.map(
		(rect) =>
			`<rect x="${String(rect.x)}" y="${String(rect.y)}" width="${String(rect.width)}" height="${String(rect.height)}" fill="white"></rect>`,
	).join('\n')
}

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${String(ORIGIN.x)} ${String(ORIGIN.y)} ${String(BOX.width)} ${String(BOX.height)}" aria-hidden="true" focusable="false">
<defs>
<filter id="josh-kit-logo-outline">
<feMorphology operator="dilate" radius="2" in="SourceAlpha" result="dilated"></feMorphology>
<feFlood flood-color="black" flood-opacity="1" result="flood"></feFlood>
<feComposite in="flood" in2="dilated" operator="in" result="outline"></feComposite>
<feComposite in="SourceGraphic" in2="outline" operator="over"></feComposite>
</filter>
</defs>
<g filter="url(#josh-kit-logo-outline)">
${rects_svg()}
</g>
</svg>`

const run_board_serve_logo = { BOX, LOGO_SVG, MARK, ORIGIN, RECTS, rects_svg }

export { run_board_serve_logo }
export type { Rect }
