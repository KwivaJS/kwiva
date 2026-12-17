// Authorization section validation: ability map, roles, admin/org settings.

import {
  assertKnownKeys,
  checkRecord,
  checkString,
  checkStringArray,
  fail,
} from "./helpers";

const AUTHORIZATION_KEYS = new Set([
  "provider",
  "abilities",
  "roles",
  "defaultRole",
  "adminUserIds",
  "organization",
  "policies",
]);
const ORGANIZATION_KEYS = new Set(["creatorRole", "dynamicAccessControl"]);
const DYNAMIC_ACCESS_KEYS = new Set(["enabled", "maximumRolesPerOrganization"]);
const ABILITY_KEYS = new Set(["resource", "actions", "scope"]);

function checkProvider(value: unknown): void {
  if (value === undefined) return;
  if (value !== "admin" && value !== "organization" && value !== "both") {
    fail("authorization.provider", '"admin" | "organization" | "both"', value);
  }
}

function checkAbilities(value: unknown): void {
  const abilities = checkRecord(value, "authorization.abilities");
  if (abilities === undefined) return;
  for (const [ability, mapping] of Object.entries(abilities)) {
    const path = `authorization.abilities.${ability}`;
    if (
      typeof mapping !== "object" ||
      mapping === null ||
      Array.isArray(mapping)
    ) {
      fail(path, "an object", mapping);
    }
    const entry = mapping as Record<string, unknown>;
    assertKnownKeys(entry, ABILITY_KEYS, path);
    checkString(entry["resource"], `${path}.resource`);
    checkStringArray(entry["actions"], `${path}.actions`);
    if (
      entry["scope"] !== undefined &&
      entry["scope"] !== "user" &&
      entry["scope"] !== "organization"
    ) {
      fail(`${path}.scope`, '"user" | "organization"', entry["scope"]);
    }
  }
}

function checkRoles(value: unknown): void {
  if (value === undefined) return;
  const roles = checkRecord(value, "authorization.roles");
  if (roles === undefined) return;
  for (const [role, statements] of Object.entries(roles)) {
    const path = `authorization.roles.${role}`;
    if (
      typeof statements !== "object" ||
      statements === null ||
      Array.isArray(statements)
    ) {
      fail(path, "an object", statements);
    }
    for (const [resource, actions] of Object.entries(
      statements as Record<string, unknown>
    )) {
      checkStringArray(actions, `${path}.${resource}`);
    }
  }
}

function checkOrganization(value: unknown): void {
  const organization = checkRecord(value, "authorization.organization");
  if (organization === undefined) return;
  assertKnownKeys(
    organization,
    ORGANIZATION_KEYS,
    "authorization.organization"
  );
  checkString(
    organization["creatorRole"],
    "authorization.organization.creatorRole"
  );
  const dynamic = checkRecord(
    organization["dynamicAccessControl"],
    "authorization.organization.dynamicAccessControl"
  );
  if (dynamic === undefined) return;
  assertKnownKeys(
    dynamic,
    DYNAMIC_ACCESS_KEYS,
    "authorization.organization.dynamicAccessControl"
  );
  if (typeof dynamic["enabled"] !== "boolean") {
    fail(
      "authorization.organization.dynamicAccessControl.enabled",
      "a boolean",
      dynamic["enabled"]
    );
  }
  const maximum = dynamic["maximumRolesPerOrganization"];
  if (
    maximum !== undefined &&
    (typeof maximum !== "number" || !Number.isInteger(maximum) || maximum < 1)
  ) {
    fail(
      "authorization.organization.dynamicAccessControl.maximumRolesPerOrganization",
      "an integer >= 1",
      maximum
    );
  }
}

export function checkAuthorization(value: unknown): void {
  const record = checkRecord(value, "authorization");
  if (record === undefined) return;
  assertKnownKeys(record, AUTHORIZATION_KEYS, "authorization");
  checkProvider(record["provider"]);
  checkAbilities(record["abilities"]);
  checkRoles(record["roles"]);
  checkString(record["defaultRole"], "authorization.defaultRole");
  checkStringArray(record["adminUserIds"], "authorization.adminUserIds");
  checkOrganization(record["organization"]);
}
