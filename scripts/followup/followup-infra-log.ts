import { stripVTControlCharacters } from 'node:util'
import { followup_failed_tests } from './followup-failed-tests'

// A download that failed before the change ran: the runner's last word after its action download
// retries, or its failure to look the action up at all; a `curl` whose last retry got a server error
// and so ended its step — a retry that got through leaves its earlier error lines behind; the CodeQL
// bundle answered with a server error; the SonarCloud scanner failed to fetch the pull request from
// the ALM before analyzing anything (joshuafolkken/kit#8848); its compute-engine task ended
// abnormally on the server (joshuafolkken/kit#9414); its analysis was never found when the quality
// gate was read (joshuafolkken/kit#9724).
const DOWNLOAD_ERRORS = [
	/^\S+ [\d:.]+ ERROR CE Task finished abnormally with status: FAILED\b/mu,
	/^\S+ (?:[\d:.]+ ERROR |##\[error\])?Failed to get Quality Gate status - Analysis with id '[^']*' is not found/mu,
	/^\S+ [\d:.]+ ERROR Something went wrong while trying to get the pullrequest with key '\d+': /mu,
	/^\S+ ##\[error\]Failed to (?:download archive|resolve action download info)/mu,
	/^\S+ curl: \(22\) The requested URL returned error: 5\d\d\r?\n\S+ ##\[error\]Process completed with exit code 22\.$/mu,
	/^\S+ curl: \(22\) The requested URL returned error: 5\d\d\r?\n\S+ \[ERROR\] Failed to download from https:\/\/\S+\r?\n\S+ ##\[error\]Process completed with exit code 1\.$/mu,
	/^\S+ ##\[error\]Unable to download and extract CodeQL CLI: Unexpected HTTP response: 5\d\d$/mu,
]

function is_download_failure(log: string): boolean {
	const plain_log = stripVTControlCharacters(log)
	const tests = followup_failed_tests.read_failed_tests(plain_log)
	if (tests.import_failure !== undefined || tests.files.length > 0) return false

	return DOWNLOAD_ERRORS.some((error) => error.test(plain_log))
}

const followup_infra_log = { is_download_failure }

export { followup_infra_log }
