const MATCHED_OPENING = ' Matched rule: '
const MATCHED_PATTERN = new RegExp(`${MATCHED_OPENING}(.+?)\\.(?:\\s|$)`, 'u')
const SPECIFIER =
	'^(node:|(?:\\.{1,2}|#scripts)/(?:[\\w.-]+/)*run-board-(sound-store|sound-player|theme-addon-load|theme-addon-find)$)'
const PLAIN = 'a\\b'

export const probe = { MATCHED_PATTERN, SPECIFIER, PLAIN }
