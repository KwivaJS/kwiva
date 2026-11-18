---
"@kwiva/data": patch
---

R1: split the query builder, model IR, instance, migrations, and relations
modules into domain folders (`query/{clauses,actions,grammars,processors}`,
`model/{concerns,instance}`, `migrations/{ddl,runner,introspect,generate,render}`,
`runtime/`). Removes the unused `ulid` dependency. Public barrel unchanged.
