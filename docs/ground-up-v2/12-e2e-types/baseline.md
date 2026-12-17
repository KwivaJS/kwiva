# Type baseline (T0)

> **Measured** 2026-12-15. This is the compiler-cost baseline the type gate
> (T1) will compare against. It is environment-limited: absolute times are not
> portable, instantiation counts are.

## 1. Method

```bash
for p in packages/*; do
  bun x tsc -p "$p/tsconfig.json" --noEmit --extendedDiagnostics
done
```

- Bun 1.4.0, TypeScript 6.0.3, Windows x64.
- Each package is compiled independently from the repository root, so a
  package's figures include the source of its `@kwivajs/*` dependencies.
  Figures are therefore **not additive across packages** and the TypeScript
  line counts are not the package's own size.
- All 18 packages compiled with zero errors.

## 2. Results

| Package      | Files | TS lines | Instantiations | Check time | Total time | Memory |
| ------------ | ----: | -------: | -------------: | ---------: | ---------: | -----: |
| core         |   570 |   13,139 |         19,904 |      0.88s |      2.15s | 246 MB |
| events       |   563 |   13,537 |         16,230 |      1.03s |      2.57s | 247 MB |
| jobs         |   597 |   18,407 |         17,268 |      1.13s |      2.67s | 263 MB |
| data         |   992 |   32,978 |        149,420 |      1.89s |      3.52s | 348 MB |
| http         | 1,022 |   36,116 |         82,007 |      2.14s |      4.28s | 341 MB |
| auth         | 1,508 |   38,475 |        128,671 |      1.92s |      4.52s | 462 MB |
| mail         |   570 |   10,200 |         14,548 |      0.78s |      2.27s | 222 MB |
| client       | 1,622 |   42,300 |         93,914 |      2.07s |      4.29s | 407 MB |
| jobs-pg-boss |   665 |   16,380 |         16,859 |      1.02s |      2.56s | 246 MB |
| mail-resend  |   569 |    9,709 |         14,608 |      0.87s |      2.53s | 256 MB |
| cli          | 1,969 |   74,039 |        189,682 |      3.44s |      6.22s | 588 MB |
| storage      |   563 |   11,533 |         14,051 |      0.80s |      2.29s | 254 MB |
| workflows    |   568 |   11,832 |         17,684 |      0.88s |      2.70s | 238 MB |
| mcp          | 1,539 |   39,464 |        151,958 |      2.56s |      5.33s | 463 MB |
| ui           | 1,575 |   40,847 |         91,175 |      2.44s |      4.91s | 424 MB |
| testing      | 1,892 |   64,761 |        180,478 |      3.30s |      6.31s | 576 MB |
| ui-kit       | 4,454 |    7,839 |        266,884 |      2.93s |      5.71s | 445 MB |
| panel        | 5,440 |   60,629 |        369,473 |      5.82s |     10.62s | 720 MB |

Serial total time: ~75s. Serial instantiations: 1,834,814 (per-package, not
additive in a meaningful sense).

## 3. Observations (Analysis)

1. **`panel` is the most expensive package**: 369k instantiations and 10.6s,
   driven by `ui-kit` + React + seven internal dependencies.
2. **`ui-kit` is the clearest type-cost outlier relative to size**: 7,839 TS
   lines but 266,884 instantiations and 4,454 files, almost all from external
   UI libraries. Source size is a poor predictor of compiler cost.
3. **`core` is cheap**: 19,904 instantiations for 13,139 lines, the lowest
   cost per line. The foundation itself is not the type-cost problem.
4. **`data` is type-heavy**: 149k instantiations for 33k lines, roughly 7.5×
   `core`'s rate. The ORM's mapped types are the main inference engine in the
   framework.
5. **`http` is moderate**: 82k instantiations for 36k lines, below `data`'s
   rate despite the contract types.
6. **`cli` and `testing` pay for integration**: 190k and 180k instantiations
   because they compile almost the whole framework.

## 4. Gate recommendation (Recommendation)

- Keep this table as the committed baseline.
- The gate fails when a package's instantiation count grows more than **5%**
  without an explicit baseline update in the same change, and when the
  reference application (100 routes / 20 models / 5 modules, built in T1)
  exceeds **2×** its hand-written baseline.
- Regenerate the baseline only when TypeScript is upgraded or a deliberate
  type-shape change lands; the diff of the baseline is part of the review.

## 5. Caveats

- Instantiation counts depend on the TypeScript version; a TS upgrade
  invalidates the baseline.
- `skipLibCheck: true` is on, so third-party declaration checking is excluded,
  but their types still instantiate (visible in `ui-kit`).
- Times include process startup and package resolution; the instantiation count
  is the stable metric.
