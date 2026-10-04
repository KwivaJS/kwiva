// Whole-repo clean (nuclear by default): removes build artifacts, caches,
// coverage, tsbuildinfo, `.kwiva` runtimes, every `node_modules`, and `bun.lock`.
// Run with `--keep-deps` (or `-d`) to keep `node_modules` and `bun.lock` so the
// dependency tree survives (still removes dist, caches, coverage, tsbuildinfo).

import { existsSync } from 'node:fs'
import { readdir, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import type { Dirent } from 'node:fs'

const ROOT = resolve(process.cwd())
const args = process.argv.slice(2)

const keepDeps = args.includes('--keep-deps') || args.includes('-d')
const help = args.includes('--help') || args.includes('-h')

if (help) {
	process.stdout.write(`Usage: bun run clean [options]

Cleans the whole kwiva repo: dist/, coverage/, **/.kwiva/, *.tsbuildinfo,
.moon/cache, .moon/stats, .moon/logs, all node_modules/, and bun.lock.

Options:
  -d, --keep-deps  Keep node_modules/ and bun.lock (artifacts-only clean).
`)
	process.exit(0)
}

const unknown = args.filter((a) => !['--keep-deps', '-d', '--help', '-h'].includes(a))
if (unknown.length > 0) {
	process.stderr.write(`clean: unknown argument(s): ${unknown.join(', ')}\n`)
	process.exit(1)
}

const manifest = JSON.parse(await Bun.file(join(ROOT, 'package.json')).text()) as {
	name?: string
}
if (manifest.name !== 'kwiva') {
	process.stderr.write('clean: must be run from the kwiva repo root.\n')
	process.exit(1)
}

const removedDirs: string[] = []
const removedFiles: string[] = []

async function removeDir(path: string): Promise<void> {
	await rm(path, { recursive: true, force: true })
	removedDirs.push(path)
}

async function removeFile(path: string): Promise<void> {
	await rm(path, { force: true })
	removedFiles.push(path)
}

const DIR_TARGETS = new Set(['dist', 'coverage', '.kwiva'])
const WALK_SKIP = new Set(['node_modules', '.git'])

async function walk(dir: string): Promise<void> {
	let entries: Dirent[]
	try {
		entries = await readdir(dir, { withFileTypes: true })
	} catch {
		return
	}
	for (const entry of entries) {
		const full = join(dir, entry.name)
		if (entry.isDirectory()) {
			if (WALK_SKIP.has(entry.name)) continue
			if (DIR_TARGETS.has(entry.name)) {
				await removeDir(full)
				continue
			}
			await walk(full)
		} else if (entry.isFile() && entry.name.endsWith('.tsbuildinfo')) {
			await removeFile(full)
		}
	}
}

async function cleanWorkspaces(): Promise<void> {
	for (const scope of ['packages', 'examples']) {
		if (!existsSync(join(ROOT, scope))) continue
		for (const name of await readdir(join(ROOT, scope))) {
			const pkgPath = resolve(ROOT, scope, name)
			if (!existsSync(join(pkgPath, 'package.json'))) continue
			if (!keepDeps && existsSync(join(pkgPath, 'node_modules'))) {
				await removeDir(join(pkgPath, 'node_modules'))
			}
		}
	}
}

await cleanWorkspaces()

if (!keepDeps) {
	if (existsSync(join(ROOT, 'node_modules'))) await removeDir(join(ROOT, 'node_modules'))
	if (existsSync(join(ROOT, 'bun.lock'))) await removeFile(join(ROOT, 'bun.lock'))
}

for (const dir of ['.moon/cache', '.moon/stats', '.moon/logs']) {
	if (existsSync(join(ROOT, dir))) await removeDir(join(ROOT, dir))
}

await walk(ROOT)

process.stdout.write(
	`clean: removed ${removedDirs.length} director${removedDirs.length === 1 ? 'y' : 'ies'}, ` +
		`${removedFiles.length} file${removedFiles.length === 1 ? '' : 's'}.\n`,
)
process.stdout.write(
	keepDeps
		? 'clean: kept node_modules and bun.lock (--keep-deps).\n'
		: 'clean: full clean — node_modules and bun.lock removed; reinstall with `bun install`.\n',
)