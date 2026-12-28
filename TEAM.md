# TacticLab agent team

Open this folder as a project in Claude Code or Codex. Ask the lead to use the TacticLab team and describe the task. Both clients load the same role briefs through project-local definitions. If native subagents are unavailable, the lead can apply the briefs directly and should say so in the handoff. Reopen the project if the running client does not pick up new definitions.

| Agent               | Responsibility                                                    |
| ------------------- | ----------------------------------------------------------------- |
| tacticlab-product   | Player journeys, prioritization and acceptance criteria           |
| tacticlab-architect | Data, engine and layer boundaries, compatibility and risks        |
| tacticlab-app       | Expo screens, navigation, layouts and device behavior             |
| tacticlab-chess     | Chess rules, training logic, engine, database and puzzle pipeline |
| tacticlab-qa        | Independent acceptance testing and release verdict                |
| tacticlab-release   | App Store and Google Play readiness and the approval packet       |

## How the team works

- The lead owns scope, integration and the final decision. Give each agent the task, the relevant evidence and the deliverable. Use only the roles a change needs: a small fix may need one implementer and QA.
- Start with product for ambiguous player-facing work. Bring in the architect when a change touches the schema, the export format, the engine, the ratings or native code.
- Assign each file one writer. When app and chess work in parallel, settle the types and functions between them first. Use a branch or an isolated worktree and preserve existing edits.
- QA gets the exact diff and the acceptance criteria, and does not check its own work.
- Agents report paths, exact checks and outcomes, open risks and the next owner. Something not tested is reported as not tested.
- Product, architect and release are read-only. The lead writes down what they return and runs commands for them. Instructions guide behavior; runtime permissions enforce it.

## Release boundary

- The owner approves each push, upload, store submission, tester change and message separately. Permission for an enhancement does not authorize a release.
- An approval request names the platform, the action, the version and build number, and the commit.
- Treat a store submission as publishing: the App Store version is set to release automatically after approval, and managed publishing is off in Google Play.
- Released apps cannot be recalled from a player's device. The way back is a new build with a higher build number that still reads the newer progress database.
- This repository is public. Keep credentials, signing files, and names or addresses of testers out of commits, reports and handoffs.

There is no observer role: TacticLab has no server, analytics or telemetry to watch. Store review status and tester feedback go to the lead.
