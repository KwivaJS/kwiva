/**
 * Controller surface — the route-registration factory, guards, and macros.
 *
 * @see defineController
 * @see guard
 * @see defineMacro
 */

export {
	defineController,
	isRouteDefinition,
	type Controller,
	type ControllerBuilder,
	type ControllerOptions,
	type GuardOptions,
} from "./define-controller.js"

export { guard } from "./guard.js"

export {
	defineMacro,
	macrosOf,
	type Macro,
	type MacroRegistry,
	type MacroOptions,
} from "./macro.js"
