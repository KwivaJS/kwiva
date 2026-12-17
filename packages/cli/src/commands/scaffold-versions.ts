// Version ranges written into a fresh `kwiva new` app. Kept in one place so a
// functionality test can compare it with each package's `package.json` and
// fail when the scaffold drifts behind a release (ADR-0139 D2).

export const SCAFFOLD_VERSIONS = {
  "@kwiva/auth": "^1.0.0",
  "@kwiva/client": "^1.0.0",
  "@kwiva/core": "^1.0.0",
  "@kwiva/data": "^1.0.0",
  "@kwiva/events": "^1.0.0",
  "@kwiva/http": "^1.0.0",
  "@kwiva/jobs": "^1.0.0",
  "@kwiva/ui": "^1.0.0",
  "@kwiva/testing": "^1.0.0",
  "@kwiva/cli": "^1.0.0",
} as const;

export type ScaffoldPackage = keyof typeof SCAFFOLD_VERSIONS;
