// Model and advanced option validation: user, account, verification and the
// `advanced` block (database ids, cookies, IP handling, background tasks).

import {
  assertKnownKeys,
  checkBoolean,
  checkPositiveInt,
  checkRecord,
  checkString,
  checkStringArray,
  fail,
} from "./helpers";
import { checkCookie } from "./nested";

const ADVANCED_KEYS = new Set([
  "database",
  "cookies",
  "cookiePrefix",
  "crossSubDomainCookies",
  "defaultCookieAttributes",
  "ipAddress",
  "useSecureCookies",
  "disableCSRFCheck",
  "disableOriginCheck",
  "generateId",
  "backgroundTasks",
]);
const ADVANCED_DATABASE_KEYS = new Set([
  "generateId",
  "joins",
  "validateSchema",
  "schemaName",
  "useNumberId",
]);
const CROSS_SUBDOMAIN_KEYS = new Set(["enabled", "domain"]);
const IP_ADDRESS_KEYS = new Set(["ipAddressHeaders", "disableIpTracking"]);
const BACKGROUND_TASK_KEYS = new Set(["enabled", "handler"]);

const USER_KEYS = new Set([
  "modelName",
  "additionalFields",
  "changeEmail",
  "deleteUser",
  "sendDeleteAccountVerification",
]);
const USER_FIELD_KEYS = new Set([
  "type",
  "required",
  "defaultValue",
  "input",
  "unique",
  "references",
  "sortable",
]);
const USER_FIELD_TYPES = new Set(["string", "number", "boolean", "date"]);
const REFERENCES_KEYS = new Set(["model", "field"]);
const CHANGE_EMAIL_KEYS = new Set(["enabled"]);
const DELETE_USER_KEYS = new Set(["enabled"]);

const ACCOUNT_KEYS = new Set([
  "modelName",
  "encryptOAuthTokens",
  "updateAccountOnSignIn",
  "accountLinking",
  "password",
]);
const ACCOUNT_LINKING_KEYS = new Set([
  "enabled",
  "trustedProviders",
  "allowDifferentEmails",
  "allowUnverifiedEmail",
]);
const PASSWORD_KEYS = new Set(["minLength", "maxLength", "hash", "verify"]);

const VERIFICATION_KEYS = new Set([
  "modelName",
  "disableCleanup",
  "storeIdentifier",
]);

function checkAdvancedDatabase(value: unknown): void {
  const database = checkRecord(value, "advanced.database");
  if (database === undefined) return;
  assertKnownKeys(database, ADVANCED_DATABASE_KEYS, "advanced.database");
  const generateId = database["generateId"];
  if (
    generateId !== undefined &&
    generateId !== "uuid" &&
    generateId !== "serial" &&
    generateId !== false &&
    typeof generateId !== "function"
  ) {
    fail(
      "advanced.database.generateId",
      '"uuid" | "serial" | false | a function',
      generateId
    );
  }
  checkBoolean(database["joins"], "advanced.database.joins");
  checkBoolean(database["validateSchema"], "advanced.database.validateSchema");
  checkString(database["schemaName"], "advanced.database.schemaName");
  checkBoolean(database["useNumberId"], "advanced.database.useNumberId");
}

function checkAdvancedTransport(record: Record<string, unknown>): void {
  const crossSubDomain = checkRecord(
    record["crossSubDomainCookies"],
    "advanced.crossSubDomainCookies"
  );
  if (crossSubDomain !== undefined) {
    assertKnownKeys(
      crossSubDomain,
      CROSS_SUBDOMAIN_KEYS,
      "advanced.crossSubDomainCookies"
    );
    checkBoolean(
      crossSubDomain["enabled"],
      "advanced.crossSubDomainCookies.enabled"
    );
    checkString(
      crossSubDomain["domain"],
      "advanced.crossSubDomainCookies.domain"
    );
  }

  checkCookie(
    record["defaultCookieAttributes"],
    "advanced.defaultCookieAttributes"
  );
  checkString(record["cookiePrefix"], "advanced.cookiePrefix");
  checkBoolean(record["useSecureCookies"], "advanced.useSecureCookies");
  checkBoolean(record["disableCSRFCheck"], "advanced.disableCSRFCheck");
  checkBoolean(record["disableOriginCheck"], "advanced.disableOriginCheck");

  const ipAddress = checkRecord(record["ipAddress"], "advanced.ipAddress");
  if (ipAddress !== undefined) {
    assertKnownKeys(ipAddress, IP_ADDRESS_KEYS, "advanced.ipAddress");
    checkStringArray(
      ipAddress["ipAddressHeaders"],
      "advanced.ipAddress.ipAddressHeaders"
    );
    checkBoolean(
      ipAddress["disableIpTracking"],
      "advanced.ipAddress.disableIpTracking"
    );
  }

  const backgroundTasks = checkRecord(
    record["backgroundTasks"],
    "advanced.backgroundTasks"
  );
  if (backgroundTasks !== undefined) {
    assertKnownKeys(
      backgroundTasks,
      BACKGROUND_TASK_KEYS,
      "advanced.backgroundTasks"
    );
    checkBoolean(
      backgroundTasks["enabled"],
      "advanced.backgroundTasks.enabled"
    );
  }
}

export function checkAdvanced(value: unknown): void {
  const record = checkRecord(value, "advanced");
  if (record === undefined) return;
  assertKnownKeys(record, ADVANCED_KEYS, "advanced");
  checkAdvancedDatabase(record["database"]);
  checkAdvancedTransport(record);
}

export function checkUser(value: unknown): void {
  const record = checkRecord(value, "user");
  if (record === undefined) return;
  assertKnownKeys(record, USER_KEYS, "user");
  checkString(record["modelName"], "user.modelName");

  const fields = checkRecord(
    record["additionalFields"],
    "user.additionalFields"
  );
  if (fields !== undefined) {
    for (const [name, field] of Object.entries(fields)) {
      const path = `user.additionalFields.${name}`;
      if (typeof field !== "object" || field === null || Array.isArray(field)) {
        fail(path, "an object", field);
      }
      const entry = field as Record<string, unknown>;
      assertKnownKeys(entry, USER_FIELD_KEYS, path);
      if (
        typeof entry["type"] !== "string" ||
        !USER_FIELD_TYPES.has(entry["type"])
      ) {
        fail(
          `${path}.type`,
          '"string" | "number" | "boolean" | "date"',
          entry["type"]
        );
      }
      checkBoolean(entry["required"], `${path}.required`);
      checkBoolean(entry["input"], `${path}.input`);
      checkBoolean(entry["unique"], `${path}.unique`);
      checkBoolean(entry["sortable"], `${path}.sortable`);
      const references = checkRecord(entry["references"], `${path}.references`);
      if (references !== undefined) {
        assertKnownKeys(references, REFERENCES_KEYS, `${path}.references`);
        checkString(references["model"], `${path}.references.model`);
        checkString(references["field"], `${path}.references.field`);
      }
    }
  }

  const changeEmail = checkRecord(record["changeEmail"], "user.changeEmail");
  if (changeEmail !== undefined) {
    assertKnownKeys(changeEmail, CHANGE_EMAIL_KEYS, "user.changeEmail");
    checkBoolean(changeEmail["enabled"], "user.changeEmail.enabled");
  }
  const deleteUser = checkRecord(record["deleteUser"], "user.deleteUser");
  if (deleteUser !== undefined) {
    assertKnownKeys(deleteUser, DELETE_USER_KEYS, "user.deleteUser");
    checkBoolean(deleteUser["enabled"], "user.deleteUser.enabled");
  }
}

export function checkAccount(value: unknown): void {
  const record = checkRecord(value, "account");
  if (record === undefined) return;
  assertKnownKeys(record, ACCOUNT_KEYS, "account");
  checkString(record["modelName"], "account.modelName");
  checkBoolean(record["encryptOAuthTokens"], "account.encryptOAuthTokens");
  checkBoolean(
    record["updateAccountOnSignIn"],
    "account.updateAccountOnSignIn"
  );

  const linking = checkRecord(
    record["accountLinking"],
    "account.accountLinking"
  );
  if (linking !== undefined) {
    assertKnownKeys(linking, ACCOUNT_LINKING_KEYS, "account.accountLinking");
    checkBoolean(linking["enabled"], "account.accountLinking.enabled");
    checkStringArray(
      linking["trustedProviders"],
      "account.accountLinking.trustedProviders"
    );
    checkBoolean(
      linking["allowDifferentEmails"],
      "account.accountLinking.allowDifferentEmails"
    );
    checkBoolean(
      linking["allowUnverifiedEmail"],
      "account.accountLinking.allowUnverifiedEmail"
    );
  }

  const password = checkRecord(record["password"], "account.password");
  if (password !== undefined) {
    assertKnownKeys(password, PASSWORD_KEYS, "account.password");
    checkPositiveInt(password["minLength"], "account.password.minLength");
    checkPositiveInt(password["maxLength"], "account.password.maxLength");
  }
}

export function checkVerification(value: unknown): void {
  const record = checkRecord(value, "verification");
  if (record === undefined) return;
  assertKnownKeys(record, VERIFICATION_KEYS, "verification");
  checkString(record["modelName"], "verification.modelName");
  checkBoolean(record["disableCleanup"], "verification.disableCleanup");
  if (
    record["storeIdentifier"] !== undefined &&
    record["storeIdentifier"] !== "plain" &&
    record["storeIdentifier"] !== "hashed"
  ) {
    fail(
      "verification.storeIdentifier",
      '"plain" | "hashed"',
      record["storeIdentifier"]
    );
  }
}
