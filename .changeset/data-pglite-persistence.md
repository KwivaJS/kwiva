---
"@kwiva/data": patch
---

Fix PGLite filesystem persistence for nested `dataDir` paths. PGLite's NodeFS creates only the leaf directory, so a configured path like `./var/pgdata` failed on first boot with `ENOENT`. The dialect now creates parent directories (recursively) before opening the database.
