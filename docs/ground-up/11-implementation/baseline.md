# Wave 0 baseline

> Recorded 2026-12-10 before any implementation edit.

## Working tree

- Branch `main`, no tags.
- 172 modified, 124 deleted, 102 untracked files (the user's pre-existing state).
- Backup: `C:\Users\MartinsDevSpace\AppData\Local\Temp\opencode\kwiva-backup\working-tree-20261210-122749.tgz` (10 MB, excludes `node_modules`, `.git`, `dist`).

## Gate result

`bun run ci` → **all stages passed**:

| Stage                                | Result                                                |
| ------------------------------------ | ----------------------------------------------------- |
| typecheck (all packages)             | pass                                                  |
| lint                                 | pass                                                  |
| unit tests (all packages)            | pass                                                  |
| examples typecheck + test            | pass                                                  |
| build (all packages)                 | pass                                                  |
| functionality (`test/functionality`) | **29 pass, 0 fail**, 13 files, 148 assertions, 3.70 s |

## Benchmark baseline (Measured, same machine)

32 connections, 3 s per case, fresh process, bombardier, Windows x64, Bun 1.4.0:

| Scenario | Kwiva RPS | bare Bun RPS |
| -------- | --------: | -----------: |
| ping     |    12,144 |       31,989 |
| param    |     9,370 |       26,217 |
| json     |     8,356 |       22,471 |
| mw3      |    15,382 |       29,535 |

Startup: 532–1,072 ms.

## Meaning

The repository is green at the start. Any failure after a wave is attributable to
the wave's changes, and any benchmark regression is measured against this table.
