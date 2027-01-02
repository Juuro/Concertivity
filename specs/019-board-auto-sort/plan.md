# Implementation Plan: Project Board Sorts Itself by Priority and Topic

**Branch**: `019-board-auto-sort` | **Date**: 2027-01-02 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/019-board-auto-sort/spec.md`

## Summary

The project gets two single-select fields, Priority and Topic, and the board view is sorted by both. GitHub then keeps every column in order. A GitHub Actions workflow fills the fields: one job reads the issue and decides whether it may be judged, a second job lets Claude judge it without tools or GitHub access, and a third job validates the answer and saves it. A daily workflow catches issues that were missed.

## Technical Context

**Language/Version**: TypeScript, run directly by Node.js 22 (built-in type stripping, no build step); GitHub Actions YAML

**Primary Dependencies**: `gh` and `jq` (preinstalled on the runner), Claude Code command line (pinned version). No new package dependencies.

**Storage**: Fields of the GitHub project. No database.

**Testing**: Vitest. `gh` is replaced by a fake; Claude is never called.

**Target Platform**: GitHub Actions, `ubuntu-latest`

**Project Type**: Repository automation

**Performance Goals**: A new or changed issue is in its place within 5 minutes (SC-002)

**Constraints**: 5 minutes per job, 8,000 characters of issue text per judgement, no secret available to a job that does not need it

**Scale/Scope**: About 200 cards, about 120 open issues, a few events per day

## Constitution Check

*GATE: checked before research and again after the design. Result both times: pass, no violations.*

| Principle | Result |
|---|---|
| I. Security and privacy | Pass. Issue text is untrusted. The judging job has no tools, no project token and no GitHub permissions. Answers are validated against fixed lists. App feedback is never sent. Secrets stay in GitHub secrets. |
| II. Data integrity | Not affected: no database change. Runs can be repeated without side effects. |
| III. Type-safe code | Pass. Typed scripts, no untyped `any`, Yarn only. Relative imports with file extension, because Node runs the files without the `@/*` alias. |
| IV. UI | Not affected. |
| V. Stateless design | Pass. Every run reads the live state again. |
| VI. External APIs | Pass. Every job has a time limit. If Claude fails, values stay, and the daily run tries again. |
| VII. Tests | Pass. Every rule is tested for the allowed and the refused case. |

**Impact statement**

- **Security/privacy**: Text of public issues goes to Anthropic, as the existing `@claude` workflow already does. App feedback is excluded (FR-018), so the privacy policy does not change.
- **Data model**: None in the app.
- **Concurrency/caching**: A newer judgement replaces a running one of the same issue. Saving is never interrupted.
- **External APIs**: GitHub Projects and Claude, only from GitHub Actions.

## Project Structure

### Documentation (this feature)

```text
specs/019-board-auto-sort/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── board-priority-workflow.md
├── checklists/requirements.md
└── tasks.md             # created by /speckit-tasks
```

### Source Code (repository root)

```text
.github/workflows/
├── board-priority.yml         # prepare → judge → save, for one issue
└── board-priority-sweep.yml   # daily catch-up
scripts/board-priority/
├── rules.ts                   # fixed lists and all decisions, no input or output
├── github.ts                  # the gh calls
├── prepare.ts                 # job 1
├── save.ts                    # job 3
├── sweep.ts                   # daily catch-up
└── *.test.ts
docs/agents/triage-labels.md   # fields, lock label, corrections
```

**Structure Decision**: All decisions live in `rules.ts`, so they can be tested without GitHub. The workflow files only connect the steps. The existing `ready-to-todo.yml` stays unchanged.
