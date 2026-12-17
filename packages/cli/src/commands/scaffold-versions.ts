// Version ranges written into a fresh `kwiva new` app. Kept in one place so a
// functionality test can compare it with each package's `package.json` and
// fail when the scaffold drifts behind a release (ADR-0139 D2).

export const SCAFFOLD_VERSIONS = {
  "@kwivajs/auth": "^1.0.0",
  "@kwivajs/client": "^1.0.0",
  "@kwivajs/core": "^1.0.0",
  "@kwivajs/data": "^1.0.0",
  "@kwivajs/events": "^1.0.0",
  "@kwivajs/http": "^1.0.0",
  "@kwivajs/jobs": "^1.0.0",
  "@kwivajs/ui": "^1.0.0",
  "@kwivajs/testing": "^1.0.0",
  "@kwivajs/cli": "^1.0.0",
} as const;

export type ScaffoldPackage = keyof typeof SCAFFOLD_VERSIONS;
