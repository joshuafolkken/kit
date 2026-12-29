import { describe, expect, it } from 'vitest'
import { followup_infra_log } from './followup-infra-log'
import { IMPORT_LOG } from './followup-job-rerun-fixture'

const ESC = '\u{1B}'

// joshuafolkken/kit#6673: the runner timed out fetching `pnpm/setup` and no test ran, yet `followup`
// stopped the lane on the red job; joshuafolkken/kit#6748: the same for a setup `curl` answered 504.
const ARCHIVE = `'https://codeload.github.com/pnpm/setup/tar.gz/a0881977'`
const CURL_ERROR = '2026-11-08T08:58:56.5220933Z curl: (22) The requested URL returned error:'
const CURL_EXIT = '2026-11-08T08:59:02.6053812Z ##[error]Process completed with exit code 22.'
const UNIT_LOG = `2026-10-27T10:00:00.0000000Z  FAIL  scripts/run/board/run-board-frame-budget.test.ts > frame budget > reads the budget\n`
const SONAR_FETCH_FAILED = `2026-11-23T12:26:40.7559275Z 12:26:40.755 ERROR Something went wrong while trying to get the pullrequest with key '8853': Illegal base64 character 2d\n`

const SONAR_CE_FAILED = `2026-12-04T08:10:00.0000000Z 08:10:00.123 ERROR CE Task finished abnormally with status: FAILED, you can check details here: https://sonarcloud.io/api/ce/task?id=x\n`

const SONAR_ANALYSIS_MISSING = `2026-12-14T08:10:00.0000000Z Could not find CE TASK 'x' retrying\n2026-12-14T08:10:05.0000000Z ##[error]Failed to get Quality Gate status - Analysis with id 'AZ1' is not found\n`

function curl_failed(status: number): string {
	return `${CURL_ERROR} ${String(status)}\n${CURL_EXIT}\n`
}

function installer_failed(status: number): string {
	return [
		`${CURL_ERROR} ${String(status)}`,
		`2026-11-08T11:54:13.0207669Z ${ESC}[0;31m[ERROR]${ESC}[0m Failed to download from https://github.com/AikidoSec/safe-chain/releases/download/1.5.27/safe-chain-linuxstatic-x64`,
		'2026-11-08T11:54:13.0242832Z ##[error]Process completed with exit code 1.',
	].join('\n')
}

describe('is_download_failure — a log of a job red because a download failed', () => {
	it.each([
		[
			'the download timed out',
			`2026-11-07T13:52:11.1370349Z ##[error]Failed to download archive ${ARCHIVE} after 3 attempts.\n`,
		],
		[
			'the download could not be resolved',
			'2026-11-07T13:46:37.4787283Z ##[error]Failed to resolve action download info.\n',
		],
		['a setup curl got a server error', curl_failed(504)],
		['an installer reported a terminal server error', installer_failed(504)],
		[
			'the CodeQL bundle got a server error',
			'2026-11-08T10:12:01.0000000Z ##[error]Unable to download and extract CodeQL CLI: Unexpected HTTP response: 504\n',
		],
		['the SonarCloud scanner could not fetch the pull request', SONAR_FETCH_FAILED],
		['the SonarCloud compute-engine task ended abnormally', SONAR_CE_FAILED],
		['the SonarCloud analysis was not found', SONAR_ANALYSIS_MISSING],
	])('is one when %s', (_label, log) => {
		expect(followup_infra_log.is_download_failure(log)).toBe(true)
	})
})

// A repository step that prints the same words is still a failure of the change, and a client error
// is not one a rerun helps.
describe('is_download_failure — a log of a failure of the change', () => {
	it.each([
		[
			'whose own step printed the download failure',
			`2026-11-07T13:52:11.1370349Z Error: Failed to download archive ${ARCHIVE}\n`,
		],
		['whose curl got a client error', curl_failed(404)],
		['whose installer got a client error', installer_failed(404)],
		[
			'whose own step exited with code one after a server error',
			`${CURL_ERROR} 504\n${CURL_EXIT.replace('22.', '1.')}`,
		],
		[
			'whose installer retried successfully before a test failed',
			`${installer_failed(504).replace('exit code 1.', 'exit code 0.')}\n${UNIT_LOG}`,
		],
		[
			'whose curl got through on a retry and a test of the change failed',
			`${CURL_ERROR} 504\n${UNIT_LOG}`,
		],
		[
			'whose Sonar quality gate failed',
			'12:26:40Z 12:26:40.755 ERROR QUALITY GATE STATUS: FAILED\n',
		],
		[
			'whose archived import failed after a download failure',
			`${IMPORT_LOG}\n2026-11-13T06:20:16.000Z ##[error]Failed to download archive`,
		],
	])('is not one %s', (_label, log) => {
		expect(followup_infra_log.is_download_failure(log)).toBe(false)
	})
})

describe('is_download_failure — a Sonar analysis not found next to a failed test', () => {
	it('is not one', () => {
		expect(followup_infra_log.is_download_failure(`${SONAR_ANALYSIS_MISSING}${UNIT_LOG}`)).toBe(
			false,
		)
	})
})
