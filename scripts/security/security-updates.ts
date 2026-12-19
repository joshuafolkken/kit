import { repo_setting } from '#scripts/repo/repo-setting'
import { security_updates_logic, type SecurityUpdatesStatus } from './security-updates-logic'

const SECURITY_FIXES_PATH = 'automated-security-fixes'

// Read the repository's Dependabot security-updates setting. Never throws and never propagates a
// non-zero exit: an unreadable answer is a reported status, not a command failure.
function read_security_updates(repo: string): SecurityUpdatesStatus {
	const { exit_code, stdout } = repo_setting.query_repo_api(`repos/${repo}/${SECURITY_FIXES_PATH}`)

	return security_updates_logic.classify_security_updates(exit_code, stdout)
}

const security_updates = {
	GH_TIMEOUT_MS: repo_setting.GH_TIMEOUT_MS,
	read_security_updates,
}

export { security_updates }
