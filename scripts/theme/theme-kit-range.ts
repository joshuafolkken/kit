// The peer range a theme add-on made against a kit release accepts, shared by `theme:new` (the range it
// writes) and `theme:launch` (the range it moves a repository to). Its own module, since
// `theme-new.ts` is a command entry with a main guard that no other module may import
// (`main-guard-boundary.test.ts`).

// This minor and every later release, open-ended across majors.
function kit_range(version: string): string {
	const [, major = '1', minor = '0'] = /^(\d+)\.(\d+)/u.exec(version) ?? []

	return `>=${major}.${minor}.0`
}

const theme_kit_range = { kit_range }

export { theme_kit_range }
