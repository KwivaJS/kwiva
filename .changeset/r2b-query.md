---
"@kwiva/data": minor
---

R2b Wave 1: relation-aware queries. Builders gain `has`, `orHas`, `whereHas`,
`orWhereHas`, `whereDoesntHave`, `orWhereDoesntHave`, `withCount`, and
`withAggregate`, compiled as correlated `IN (SELECT …)` / aggregate sub-selects
(through relations nest a second sub-select). Count/sum/avg results are
coerced to numbers and exposed on hydrated rows (`commentsCount`, …).
Unsupported shapes (morphTo existence filters, aggregates over through
relations) throw rather than emit wrong SQL.
