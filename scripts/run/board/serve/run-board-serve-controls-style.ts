import { run_board_serve_demo_keys } from './run-board-serve-demo-keys'

// joshuafolkken/kit#9371: the look of a served board's buttons (`run-board-serve-controls.ts`). One
// button in the corner, `⋯`, always whole — never dimmed; over it, the menu it opens, its entries named
// in words; over that, the themes pinned open — their list, demo mode's play keys and the theme button.
// Each button is 44 CSS px, inside the screen's safe area; only the buttons and the open lists take a
// click, the rest of the group's box is the board's.

const CONTROLS_STYLE = `
#controls {
	position: fixed; z-index: 12; display: flex; flex-direction: column; gap: 8px; align-items: flex-end;
	right: calc(8px + env(safe-area-inset-right, 0px)); bottom: calc(8px + env(safe-area-inset-bottom, 0px));
	touch-action: manipulation; user-select: none; -webkit-user-select: none; pointer-events: none;
}
#controls button, #board-menu, #theme-menu { pointer-events: auto; }
#controls [hidden] { display: none; }
#controls button {
	min-width: 44px; height: 44px; padding: 0 10px; border-radius: 8px; cursor: pointer;
	background: rgba(0, 0, 0, .78); color: #fff; border: 1px solid rgba(255, 255, 255, .65);
	font: 17px/1 system-ui, -apple-system, "Segoe UI", sans-serif;
}
#controls button:disabled { opacity: .35; cursor: default; }
#more-button { font-size: 22px; }
#theme-panel { display: flex; flex-direction: column; gap: 8px; align-items: flex-end; }
#board-menu, #theme-menu {
	display: flex; flex-direction: column; min-width: 168px; overflow: hidden;
	background: rgba(0, 0, 0, .94); border: 1px solid rgba(255, 255, 255, .65); border-radius: 8px;
}
#theme-menu {
	max-height: calc(100vh - 128px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
	max-height: calc(100dvh - 128px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
}
#theme-list {
	display: flex; flex-direction: column; flex: 1 1 auto; min-height: 44px; overflow-y: auto;
	-webkit-overflow-scrolling: touch; scrollbar-width: thin; scrollbar-color: rgba(255, 255, 255, .6) transparent;
}
#theme-list::-webkit-scrollbar { width: 6px; }
#theme-list::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, .6); border-radius: 3px; }
#board-menu button, #theme-menu button {
	position: relative; flex: none; border: 0; border-radius: 0; background: none; text-align: left;
	padding: 0 14px 0 34px;
}
#board-menu button[aria-checked="true"], #theme-menu button[aria-checked="true"] { background: rgba(255, 255, 255, .16); }
#board-menu button[aria-checked="true"]::before, #theme-menu button[aria-checked="true"]::before {
	content: '✓'; position: absolute; left: 12px;
}
#theme-menu #demo-item { border-top: 1px solid rgba(255, 255, 255, .65); }
#sound-item.locked::after { content: ' · tap to allow'; color: #aaa; }
#zoom {
	display: flex; align-items: center; padding-left: 34px;
	border-top: 1px solid rgba(255, 255, 255, .65); border-bottom: 1px solid rgba(255, 255, 255, .65);
}
#zoom-label { flex: 1 1 auto; padding-right: 8px; font: 17px/1 system-ui, -apple-system, "Segoe UI", sans-serif; }
#board-menu #zoom button { padding: 0 10px; text-align: center; }
#power-item svg { display: inline-block; width: 18px; height: 18px; margin-right: 4px; vertical-align: -3px; }
${run_board_serve_demo_keys.DEMO_KEYS_STYLE}`

const run_board_serve_controls_style = { CONTROLS_STYLE }

export { run_board_serve_controls_style }
