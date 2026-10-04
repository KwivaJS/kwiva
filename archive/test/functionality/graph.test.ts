// B001 — first real test in the repo: the @kwiva/* package dependency graph must
// have zero cycles (ADR-0017 "many equal packages, independent versioning" only
// works if the graph stays acyclic). Moon additionally fails on cyclic project
// dependencies at graph build time; this test guards the manifest layer too.

import { describe, expect, test } from 'bun:test'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

async function packageManifests(): Promise<Array<{ name: string; deps: string[] }>> {
  const entries = await readdir('packages', { withFileTypes: true })
  const manifests: Array<{ name: string; deps: string[] }> = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const manifest = JSON.parse(
      await readFile(join(process.cwd(), 'packages', entry.name, 'package.json'), 'utf8'),
    ) as { name: string; dependencies?: Record<string, string> }
    if (!manifest.name) continue
    manifests.push({
      name: manifest.name,
      deps: Object.keys(manifest.dependencies ?? {}),
    })
  }
  return manifests
}

function findCycle(nodes: string[], edges: Map<string, string[]>): string[] | null {
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const stack: string[] = []
  const cycleStart = new Set<string>()

  const dfs = (node: string, start: string): boolean => {
    visiting.add(node)
    stack.push(node)
    cycleStart.add(start)
    for (const next of edges.get(node) ?? []) {
      if (visited.has(next)) continue
      if (visiting.has(next)) return true
      if (dfs(next, start)) return true
    }
    stack.pop()
    visiting.delete(node)
    visited.add(node)
    return false
  }

  for (const node of nodes) {
    if (!visited.has(node)) {
      if (dfs(node, node)) return [...stack]
    }
  }
  void cycleStart
  return null
}

describe('package dependency graph', () => {
  test('resolves cleanly from the workspace root', async () => {
    const manifests = await packageManifests()
    const names = manifests.map((m) => m.name)
    expect(names.length).toBeGreaterThan(0)

    const edges = new Map<string, string[]>()
    for (const manifest of manifests) edges.set(manifest.name, manifest.deps)

    // Every in-repo dep must resolve to a real @kwiva/* workspace package.
    // External engines (@logtape/*, @clack/*, ...) are allowed at this stage —
    // they are the wrapped engines each package owns (ADR-0022, ADR-0023); the
    // import-level gate arrives with the oxlint `no-engine-imports` rule (B013).
    // Any misspelled @kwiva/* dep still fails here.
    for (const manifest of manifests) {
      for (const dep of manifest.deps) {
        if (dep.startsWith('@kwiva/')) {
          expect(names).toContain(dep)
        }
      }
    }
  })

  test('contains no cycles', async () => {
    const manifests = await packageManifests()
    const names = manifests.map((m) => m.name)
    const edges = new Map<string, string[]>()
    for (const manifest of manifests) edges.set(manifest.name, manifest.deps)

    const cycle = findCycle(names, edges)
    if (cycle) throw new Error(`cycle detected in package graph: ${cycle.join(' → ')}`)
  })
})