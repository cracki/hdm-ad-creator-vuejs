#!/usr/bin/env node
/**
 * Release gate — verifies that what is SERVING is what was just built.
 *
 * QA8 (C58): the panel footer kept reporting a hand-set commit from four
 * releases earlier and the backend /health/version echoed stale environment
 * values, so nobody could tell whether a fix had actually been deployed.
 * Both builds now carry their real commit; this script compares the deployed
 * identity with the commits you expect and fails the release on any mismatch.
 *
 * Usage:
 *   node qa-remediation/verify_release.mjs --fe <frontend-url> --be <backend-url> \
 *        [--fe-sha <sha>] [--be-sha <sha>] [--allow-pending-migrations]
 *
 * Exit code 0 only when every deployed identity is real (not a placeholder),
 * matches the expected sha when one is given, and the backend reports no
 * pending migrations.
 */

const PLACEHOLDERS = new Set(['', 'unknown', 'none', 'null', 'dev'])

function parseArgs(argv) {
  const args = { allowPendingMigrations: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--allow-pending-migrations') {
      args.allowPendingMigrations = true
    } else if (arg.startsWith('--')) {
      args[arg.slice(2)] = argv[i + 1]
      i += 1
    }
  }
  return args
}

function meaningful(value) {
  const text = String(value ?? '').trim()
  return text && !PLACEHOLDERS.has(text.toLowerCase()) ? text : null
}

function sameCommit(deployed, expected) {
  if (!deployed) return false
  const a = String(deployed).toLowerCase()
  const b = String(expected).toLowerCase()
  return /^[0-9a-f]{7,40}$/.test(a) && /^[0-9a-f]{7,40}$/.test(b)
    && (a.startsWith(b) || b.startsWith(a))
}

async function fetchJson(url, label) {
  const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error(`${label}: HTTP ${response.status} for ${url}`)
  return response.json()
}

async function frontendIdentity(base) {
  const root = base.replace(/\/$/, '')
  try {
    const info = await fetchJson(`${root}/version.json`, 'frontend version.json')
    return { commit: info.commit, builtAt: info.builtAt, version: info.version, source: 'version.json' }
  } catch (error) {
    // Builds without version.json: the entry chunk still logs its build label
    // ("HDM Ad Creator v1.0.0 (<commit>)") in the console banner.
    const html = await (await fetch(`${root}/`, { signal: AbortSignal.timeout(20_000) })).text()
    const entry = html.match(/src="(\/assets\/index-[^"]+\.js)"/)
    if (!entry) throw new Error(`no entry chunk found (${error.message})`)
    const chunk = await (await fetch(`${root}${entry[1]}`, { signal: AbortSignal.timeout(20_000) })).text()
    const label = chunk.match(/v\d+\.\d+\.\d+\s*\(([0-9a-f]{7,40})\)/)
    if (!label) throw new Error(`no build label in ${entry[1]} (${error.message})`)
    return { commit: label[1], builtAt: null, version: null, source: 'entry chunk label' }
  }
}

async function backendIdentity(base) {
  const url = `${base.replace(/\/$/, '')}/health/version/`
  const info = await fetchJson(url, 'backend health/version')
  return {
    commit: meaningful(info.commit),
    builtAt: meaningful(info.build_at),
    version: meaningful(info.version),
    migrationsPending: info.migrations_pending,
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const feSha = args['fe-sha']
  const beSha = args['be-sha']
  if (!args.fe || !args.be) {
    console.error('usage: verify_release.mjs --fe <url> --be <url> [--fe-sha <sha>] [--be-sha <sha>]')
    process.exit(2)
  }

  const problems = []
  const lines = []

  try {
    const fe = await frontendIdentity(args.fe)
    const feCommit = meaningful(fe.commit)
    lines.push(`frontend  commit=${feCommit ?? '(placeholder: ' + fe.commit + ')'} built=${fe.builtAt ?? '?'} via ${fe.source}`)
    if (!feCommit) problems.push('frontend: the deployed build has no real commit (build argument missing)')
    if (fe.source !== 'version.json' || !fe.builtAt || !Number.isFinite(Date.parse(fe.builtAt))) {
      problems.push('frontend: version.json with a valid build timestamp is required')
    }
    if (feSha && !sameCommit(feCommit, feSha)) {
      problems.push(`frontend: deployed ${feCommit} but expected ${feSha}`)
    }
  } catch (error) {
    problems.push(`frontend: ${error.message}`)
  }

  try {
    const be = await backendIdentity(args.be)
    lines.push(`backend  commit=${be.commit ?? '(none)'} built=${be.builtAt ?? '?'} migrations_pending=${be.migrationsPending ?? '?'}`)
    if (!be.commit) problems.push('backend: the deployed build has no real commit')
    if (!be.builtAt || !Number.isFinite(Date.parse(be.builtAt))) {
      problems.push('backend: a valid build_at is required')
    }
    if (beSha && !sameCommit(be.commit, beSha)) {
      problems.push(`backend: deployed ${be.commit} but expected ${beSha}`)
    }
    if (!args.allowPendingMigrations && be.migrationsPending !== 0) {
      problems.push(`backend: migrations_pending=${be.migrationsPending} (expected 0)`)
    }
  } catch (error) {
    problems.push(`backend: ${error.message}`)
  }

  console.log(lines.join('\n'))
  if (problems.length > 0) {
    console.error('\nRELEASE NOT VERIFIED:\n - ' + problems.join('\n - '))
    process.exit(1)
  }
  console.log('\nRelease verified: the deployed builds match.')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
