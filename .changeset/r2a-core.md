---
"@kwiva/core": minor
---

R2a: `defineApp` gains the additive `commands` array and the opaque
`CommandDefinition` seam; `discoverKind(root, kind)` exposes single-folder
discovery so the CLI can load commands without importing the whole app tree.
