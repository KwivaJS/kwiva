// Version ranges written into a fresh `kwiva new` app. Kept in one place so a
// functionality test can compare it with each package's `package.json` and
// fail when the scaffold drifts behind a release (ADR-0139 D2).

export const SCAFFOLD_VERSIONS = {
  "@kwiva/auth": "^0.2.0",
  "@kwiva/client": "^0.2.0",
  "@kwiva/core": "^0.2.0",
  "@kwiva/data": "^0.2.0",
  "@kwiva/events": "^0.2.0",
  "@kwiva/http": "^0.2.0",
  "@kwiva/jobs": "^0.2.0",
  "@kwiva/ui": "^0.2.0",
  "@kwiva/testing": "^0.1.0",
  "@kwiva/cli": "^0.3.0",
} as const;

export type ScaffoldPackage = keyof typeof SCAFFOLD_VERSIONS;
