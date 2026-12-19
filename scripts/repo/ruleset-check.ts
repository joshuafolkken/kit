import path from 'node:path'
import { file_reader } from '#scripts/lib/read-file'
import { required_checks_logic } from './required-checks-logic'

// The required status checks a checkout should carry, decided by the jobs its distributed workflows
// define on disk. `josh repo:apply` puts them on the `main` ruleset; `josh doctor` reads whether any apply.
function expected_in(root: string): Array<string> {
	return required_checks_logic.expected_checks((workflow) =>
		file_reader.read_if_readable(path.join(root, workflow)),
	)
}

const ruleset_check = { expected_in }

export { ruleset_check }
