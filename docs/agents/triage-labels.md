# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the "Label in our tracker" column to match whatever vocabulary you actually use.

# Priority and Topic

The project board has two fields that decide the order of the cards. The board view is sorted by Priority first and Topic second, so cards cannot be moved up or down by hand.

| Priority | Meaning                                                          |
| -------- | ---------------------------------------------------------------- |
| P0       | Security hole, privacy leak, data loss                           |
| P1       | Wrong money or data, launch or legal blocker, security hardening |
| P2       | Normal bugs, planned features                                    |
| P3       | Ideas, nice-to-have                                              |

Topics, in the order of the board: Security, Legal and privacy, Billing, Account, Admin, Concerts, Bands, Maps and venues, Statistics, Sharing and social, Design system, iOS, Launch and marketing, Maintenance, Other.

Claude chooses both values when an issue is opened, reopened, edited or relabelled (`.github/workflows/board-priority.yml`). A daily run catches issues that were missed.

- **Correct a value:** add the label `priority-locked` first, then change the value on the board. The automation leaves both values alone as long as the label is there. Without it, the next judgement may replace them.
- **Judge an issue again:** start the workflow "Board priority" by hand with the issue number, or remove `priority-locked`.
- **Issues by strangers** are judged only after someone with write access has changed a label on them. Without that, they stay in Backlog without values.
- **Issues from in-app feedback** are never sent to Claude. Set their values by hand. They are recognised by the line `Feedback ID:`, the label `feedback` or a title that starts with `[Feedback]`, so keep at least one of them.
- **Change the lists:** change the options of the project field and `scripts/board-priority/rules.ts` together. Keep the IDs of existing options, otherwise their cards lose the value.
