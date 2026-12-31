# Token-Saving Skills — Practical Guide

Four skills from [tejvirmann/token-saving-skills](https://github.com/tejvirmann/token-saving-skills) are installed globally for this Windows user. The checked source revision is `5a8f62f2d68243e29d985ee18ed040793ea4267b`. The upstream repository describes `hermes` as proposed; it is not installed.

## What each skill does

| Skill | Best use | Important limitation |
|---|---|---|
| `caveman` | Shorter responses during a session. | Savings depend on the task; concise wording must not omit important warnings or detail. |
| `handoff` | Summarize progress and next steps before switching sessions. | Review the generated document for accuracy and secrets. |
| `graphify` | Explore relationships in a codebase using a generated graph. | The skill is installed, but its separate `graphify` CLI is **not installed**: installation ran out of disk space. Graphs may be incomplete or stale; verify important conclusions against source files. |
| `printing-press` | Scaffold a small reusable CLI with JSON output. | It writes code; review and test the generated tool before relying on it. |

## How to invoke

Use the matching command in the chat input, or request the skill explicitly in natural language:

```text
/caveman
/caveman ultra
/caveman off
/handoff
/graphify .
/printing-press notes
```

The skill definitions live under `C:\Users\Admin\.config\opencode\skills\`; matching slash-command templates live under `C:\Users\Admin\.config\opencode\commands\`. Both were discovered by the running service. Existing project-local skills were left untouched.

### Handoff example

Ask `/handoff` near the end of a long task. Review its goal, current state, exact next action, relevant file paths, and open questions. Before sharing it or starting a new session, check that it contains no credentials, personal data, or other sensitive material. Paste or reference the resulting handoff in the new session.

### Graphify prerequisite

Free disk space first. Then install the third-party `graphifyy` package using an isolated environment or an approved Python package manager, ensure its `graphify` executable is on PATH, and verify `graphify --help`. Review the package and dependencies according to your organization's policy before installation. An attempted isolated installation on this machine failed with `No space left on device`; its incomplete virtual environment was removed. No graph was generated.

Once installed, request `/graphify .` for the current project. Generated `graphify-out/` files belong to that project. Review them before committing or sharing, and rebuild when source changes. The skill's source examples use Unix shell syntax; on Windows, use PowerShell equivalents. Some commands or language parsers may not work as described until checked against the installed CLI.

## Suggested workflow for a Godot project

1. In the Godot project directory, use normal exploration first; enable `/caveman` only if brief answers are useful.
2. If graphify has been installed and supports the relevant Godot/GDScript files, generate a graph. Treat it as an index, not a replacement for checking scenes, scripts, signals, and `project.godot`. Godot/GDScript compatibility has **not** been tested here.
3. Use `/printing-press` only when a small repeatable utility is justified; review what it creates before running it.
4. Before switching sessions, use `/handoff` and review the output for secrets and stale assumptions.

Token savings are not guaranteed: a graph build, detailed handoff, or generated utility can cost more than direct inspection for a small task. No quantitative token-saving claim was independently measured during installation.
