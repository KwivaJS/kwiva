---
"@kwiva/ui": minor
---

Use the audited `devalue` serializer for island props and parse them with
`devalue.parse` on hydration. Rich values (Dates, `undefined`, BigInt) now
round-trip, and `<` is never emitted raw. `serializeSeed` keeps its existing
inline-script format.
