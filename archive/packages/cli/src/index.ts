// @kwiva/cli — the `kwiva` binary toolkit. See docs/framework/engineering/01-cli.md.
// B004: Clack-powered CLI shell (ADR-0023).

// Importing the command modules registers them with the router.
import "./commands/make.js"
import "./commands/dev.js"
import "./commands/db.js"
import "./commands/check.js"
import "./commands/build.js"
import "./commands/preview.js"

export { bootstrapApp, type RunningApp, type DevConfig } from "./commands/dev.js"

export {
	runBuild,
	generateServerEntry,
	generateBinaryEntry,
	compileBinary,
	binaryName,
	SERVER_ENTRY,
	BINARY_ENTRY,
	OUTPUT_DIR,
	type BuildOptions,
	type BuildResult,
} from "./commands/build.js"

export { previewFile } from "./commands/preview.js"

export { runCheck, type CheckOptions, type CheckResult, type ToolResult } from "./commands/check.js"

export {
	runLintRules,
	noEngineImports,
	noRawFetchInLoaders,
	noSecretsInClient,
	defineXFileConventions,
	lowercasePaths,
	LINT_RULES,
	ENGINE_MODULES,
	type LintRule,
	type LintViolation,
} from "./lint-rules.js"

export {
	scaffoldModel,
	scaffoldController,
	scaffoldPage,
	type ScaffoldResult,
	type ScaffoldOptions,
} from "./commands/make.js"

export {
	pluralize,
	kebab,
	pascal,
	modelTemplate,
	controllerTemplate,
	pageTemplate,
	pageFileName,
} from "./templates.js"

export {
	setCliFlags,
	isInteractive,
	isCancel,
	NonInteractiveError,
	intro,
	outro,
	log,
	text,
	select,
	multiselect,
	confirm,
	spinner,
	tasks,
	cancel,
	type Spinner,
} from "./prompt.js"

export {
	parseGlobalFlags,
	DEFAULT_FLAGS,
	type GlobalFlags,
} from "./flags.js"

export {
	register,
	defineCommand,
	commands,
	run,
	helpText,
	versionText,
	suggest,
	type CommandDefinition,
	type CommandHandlerContext,
} from "./router.js"