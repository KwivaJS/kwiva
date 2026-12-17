# Kwiva benchmark results (measured with bombardier)

Generated: 2026-12-04T08:54:50.683Z
Bun: 1.4.0 · bombardier: · Platform: win32/x64
3s per case, 64 connections unless noted. Startup to first response: 353.1 ms. Bundle: 562.0 KB (entry only; @kwivajs/* external).

| Case         |      RPS |    Mean ms |    P50 |    P95 |    P99 |   2xx |   4xx | 5xx |
| ------------ | -------: | ---------: | -----: | -----: | -----: | ----: | ----: | --: |
| ping         | 27,046.8 |   2361.663 |   2148 |   4005 |   5500 | 81188 |     0 |   0 |
| query        |   14,544 |   4425.223 |   3868 |   9199 |  14590 | 43283 |     0 |   0 |
| body         | 13,658.3 |   4677.864 |   4002 |   8965 |  13442 | 41021 |     0 |   0 |
| video        |     24.6 | 295143.286 | 309060 | 365998 | 367998 |    56 |     0 |   0 |
| middleware-1 |   27,361 |   2336.197 |   2171 |   3938 |   5178 | 82078 |     0 |   0 |
| middleware-3 | 26,709.6 |   2393.363 |   2132 |   4001 |   5102 | 80127 |     0 |   0 |
| validation   | 23,731.1 |    2693.35 |   2271 |   4874 |   6825 | 71209 |     0 |   0 |
| error        | 21,917.6 |     2918.7 |   2457 |   5001 |   9586 |     0 | 65722 |   0 |
| service      | 22,972.3 |   2809.238 |   2240 |   4984 |   7980 | 68250 |     0 |   0 |
