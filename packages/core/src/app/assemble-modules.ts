// Module assembly (ADR-0108) — global units, module units, identity
// projections, prefixes and collision checks in one deterministic pass.

import { KwivaError } from "../errors/errors";

import type { AppDefinition } from "./define-app";
import { assembleGlobal } from "./assemble-global";
import { DEFAULT_FOLDERS, type UnitKind } from "./discover";
import { assertNoCollisions } from "./modules/collisions";
import { isModuleDefinition } from "./modules/define-module";
import { discoverModules } from "./modules/discover-modules";
import { discoverModuleUnits } from "./modules/discover-module-units";
import { mergeUnits } from "./modules/merge";
import { projectUnits, toRegistry } from "./modules/projections";
import type {
  ModuleAssembly,
  ModuleScope,
  ModuleUnitRegistry,
} from "./modules/types";
import { providerName } from "./providers/define-provider";
import type { ProviderModule } from "./providers/graph";

function emptyModuleUnits(): ModuleUnitRegistry {
  const units = {} as ModuleUnitRegistry;
  for (const kind of Object.keys(DEFAULT_FOLDERS) as UnitKind[]) {
    units[kind] = [];
  }
  return units;
}

/**
 * Additive modules from `AppDefinition.modules` (out-of-tree packages).
 * In v1 they contribute context bags and a scope identity; their units are
 * still registered through the additive unit arrays.
 */
function additiveModules(app: AppDefinition): ModuleScope[] {
  const scopes: ModuleScope[] = [];
  for (const [index, unit] of (app.modules ?? []).entries()) {
    if (!isModuleDefinition(unit)) {
      throw new TypeError(
        `AppDefinition.modules[${index}] is not a module definition`
      );
    }
    scopes.push({
      name: `additive:${index}`,
      identity: `AdditiveModule${index}`,
      source: "<additive>",
      definition: unit,
    });
  }
  return scopes;
}

/**
 * Turn each module's declared providers into a visibility boundary. An
 * export must be one of the module's own providers: exporting something a
 * module does not own would silently expose another module's private token.
 */
function providerModulesOf(modules: readonly ModuleScope[]): ProviderModule[] {
  const out: ProviderModule[] = [];
  for (const scope of modules) {
    const providers = scope.definition.providers ?? [];
    const exports = scope.definition.exports ?? [];
    for (const exported of exports) {
      if (!providers.includes(exported)) {
        throw new KwivaError(
          "INTERNAL",
          `module "${scope.name}" exports provider "${providerName(exported)}" it does not provide`
        );
      }
    }
    if (providers.length > 0)
      out.push({ name: scope.name, providers, exports });
  }
  return out;
}

/**
 * Assemble an app with feature modules. Global discovery and additive arrays
 * run first; module units are appended, validated, projected and prefixed.
 */
export async function assembleModules(
  app: AppDefinition,
  root: string = process.cwd()
): Promise<ModuleAssembly> {
  const global = await assembleGlobal(app, root);
  const folderModules = await discoverModules(root);
  const modules = [...folderModules, ...additiveModules(app)];

  const units = emptyModuleUnits();
  for (const scope of folderModules) {
    const found = await discoverModuleUnits(root, scope);
    for (const kind of Object.keys(found) as UnitKind[]) {
      units[kind].push(...found[kind]);
    }
  }

  const merged = mergeUnits(global, units);
  assertNoCollisions(merged);
  return {
    modules,
    units,
    registry: toRegistry(projectUnits(merged)),
    providerModules: providerModulesOf(modules),
  };
}
