# Phase 4 Verification Gate

Run after R15–R18 are completed.

## Commands

```bash
# After any fix batches spawned by R15/R16
bun test packages/http
```

## Evidentiary gate (more important than the command)

Each of R15–R18's findings notes must update `04-cross-package-consistency-matrix.md`:

| Batch | Table section | Must replace |
|---|---|---|
| R15 | §3 (engine-hiding) | "Unverified" for `http` → confirmed-clean or new finding |
| R16 | §7 (test-to-source ratio) | Confirm adapter tests exist or write them |
| R17 | §5 (error-handling) | All 5 "Unverified" cells → confirmed patterns |
| R18 | §8 (row naming) | "Unverified" → confirmed-consistent or finding |

## Acceptance criteria

| Check | Expected | Fail action |
|---|---|---|
| `bun test packages/http` | All pass | Fix test failures from R15/R16 |
| 04's §3 for `http` | Not "Unverified" | R15 didn't complete its findings note |
| 04's §5 for all 5 packages | Not "Unverified" | R17 didn't complete its audit |
| 04's §8 | Not "Unverified" | R18 didn't complete its trace |

## A Phase 4 batch that closes with "looked fine" and no updated table cell has NOT completed its job.
