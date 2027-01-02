# Tasks: Project Board Sorts Itself by Priority and Topic

**Input**: Design documents from `/specs/019-board-auto-sort/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: Included. The constitution (VII) requires them.

**Format**: `- [ ] [ID] [P?] [Story?] Description`. [P] means: can be done in parallel.

## Phase 1: Setup

- [x] T001 Create the project fields Priority and Topic with the values and order from `specs/019-board-auto-sort/data-model.md`, and the label `priority-locked`

## Phase 2: Foundational

- [x] T002 Implement the value lists, the lookup of field and option IDs, and the `gh` calls in `scripts/board-priority/rules.ts` and `scripts/board-priority/github.ts`

## Phase 3: User Story 1 - Every column is always in order (P1) 🎯 MVP

**Goal**: All open issues have both values, and the board is sorted by them.

**Independent Test**: Move a card between two columns; it lands in the right place both times.

- [x] T003 [US1] Propose a Priority and a Topic for every open issue, based on the current order, and show the maintainer the sorted list (FR-022)
- [ ] T004 [US1] After the maintainer's OK: add missing issues to the board and write the approved values (FR-019)
- [ ] T005 [US1] Maintainer: set the sort in the board view as described in `specs/019-board-auto-sort/quickstart.md`

## Phase 4: User Story 4 - Strangers cannot misuse the automation (P1)

**Goal**: The protection exists before anything is judged automatically.

**Independent Test**: The tests for strangers, app feedback, hostile text and invalid answers pass.

- [x] T006 [P] [US4] Write tests in `scripts/board-priority/rules.test.ts`: trusted and untrusted events, a released stranger's issue, app feedback (all three marks), escaping and the limit of 8,000 characters, valid and invalid answers
- [x] T007 [US4] Implement these rules, the prompt and the answer check in `scripts/board-priority/rules.ts`

## Phase 5: User Story 2 - New and changed issues are judged automatically (P1)

**Goal**: Every issue that may be judged gets its values without any action.

**Independent Test**: With a faked `gh`, `prepare` and `save` do what the table in `data-model.md` says.

- [x] T008 [P] [US2] Write tests in `scripts/board-priority/prepare.test.ts`, `save.test.ts` and `sweep.test.ts`
- [x] T009 [US2] Implement `scripts/board-priority/prepare.ts`: read the issue, add it to the board, decide, output the prompt
- [x] T010 [US2] Implement `scripts/board-priority/save.ts`: check the answer, read the issue again, write changed values
- [x] T011 [US2] Implement `scripts/board-priority/sweep.ts`: start a run for each issue without values
- [x] T012 [US2] Create `.github/workflows/board-priority.yml` as in `contracts/board-priority-workflow.md`
- [x] T013 [P] [US2] Create `.github/workflows/board-priority-sweep.yml`, daily and by hand

## Phase 6: User Story 3 - The maintainer has the last word (P2)

**Goal**: Locked values stay.

**Independent Test**: The lock tests for `prepare`, `save` and `sweep` pass, also when the lock is added during a judgement.

- [x] T014 [US3] Add the lock to the tests and to `scripts/board-priority/rules.ts`, `prepare.ts`, `save.ts` and `sweep.ts`

## Phase 7: Polish

- [x] T015 [P] Describe fields, values, lock and corrections in `docs/agents/triage-labels.md` (FR-020)
- [x] T016 Run `yarn lint`, `yarn test` and a syntax check of both workflows, and try the `judge` command locally
- [x] T017 Commit, push and open the pull request
- [ ] T018 After the merge: run the checks in `specs/019-board-auto-sort/quickstart.md`, including at least 5 manipulative texts (SC-006), and close the test issues

## Dependencies

- T001 → T002 → everything else
- US1 (T003 to T005) needs only Phases 1 and 2
- US4 → US2 → US3; US4 comes first so that nothing is judged without protection
- T018 needs T004 and the merge
- **Merge only after T004**: otherwise the daily run would judge all open issues before the maintainer has approved the first values

**In parallel**: T003 alongside Phases 4 to 6; T006 and T008; T013 and T015.

## Implementation Strategy

US1 alone is already useful: the board is sorted, and only new issues need values by hand. US4, US2 and US3 ship together in one pull request.
