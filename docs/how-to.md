# How-to guides

For anyone who knows what they want to do but not which command does it. Each guide covers one task: when to use it, the steps in order, how to check it worked, and the usual failures. The guides link to the reference for arguments and details rather than repeating them — [josh-commands.md](./josh-commands.md) stays the single source for every command.

## Set up

| I want to…                                      | Guide                                                      |
| ----------------------------------------------- | ---------------------------------------------------------- |
| Add kit to a project I already have             | [Add kit to an existing project](./how-to/add-kit.md)      |
| Move between the `basic` and `full` profiles    | [Switch a project's profile](./how-to/switch-profile.md)   |
| Get a Telegram message when a run needs me      | [Set up notifications](./how-to/set-up-notifications.md)   |
| Run the project in a cloud session or container | [Run kit in a cloud session](./how-to/run-in-the-cloud.md) |
| Take kit out of a project again                 | [Remove kit from a project](./how-to/uninstall.md)         |

## Keep up to date

| I want to…                                | Guide                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------- |
| Upgrade kit and pull in its updated files | [Update kit](./how-to/update-kit.md)                                  |
| Update dependencies without losing pins   | [Update dependencies](./how-to/update-dependencies.md)                |
| Change a rule or config kit ships         | [Change a rule kit distributes](./how-to/change-distributed-rules.md) |

## Work with agents

| I want to…                                       | Guide                                                                     |
| ------------------------------------------------ | ------------------------------------------------------------------------- |
| Have an agent plan, implement or merge an Issue  | [Run Issues with the workflow keywords](./how-to/run-issues.md)           |
| Let an agent work through many Issues unattended | [Run the backlog unattended](./how-to/run-backlog.md)                     |
| Verify a user's automatic-execution prohibition  | [Auto-ok provenance](./how-to/auto-ok-provenance.md)                      |
| Prepare dependent Issues before publication      | [Prepare dependent issues](./how-to/prepare-issues.md)                    |
| Continue or clean up after a run stopped         | [Recover a stopped run](./how-to/recover-a-run.md)                        |
| Let one Issue's lane run past its size guide     | [Approve a lane plan past its size guide](./how-to/lane-size-approval.md) |
| Land a producer's `wip/<name>` branch by hand    | [Land a wip branch by hand](./how-to/land-a-wip-branch.md)                |

## Fix problems

| I want to…                                       | Guide                                                    |
| ------------------------------------------------ | -------------------------------------------------------- |
| Get a red `josh gate` or CI run green            | [Fix a failing gate or CI](./how-to/fix-gate-and-ci.md)  |
| Report a defect that lives in another repository | [Report a bug upstream](./how-to/report-upstream-bug.md) |

Looking up an error message instead? See [troubleshooting.md](./troubleshooting.md).

Maintaining kit itself — releasing it, or reading why a rule is the way it is? Start at [Maintaining kit](./maintainers/README.md).
