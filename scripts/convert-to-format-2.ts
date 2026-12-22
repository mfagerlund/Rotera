/**
 * Rewrites .rotera files (or exported project .json files) of format 0 or 1 as format 2, in place.
 * See format-2.ts for what changes. Files that are already format 2 are skipped.
 *
 * Usage: npx tsx scripts/convert-to-format-2.ts [--dry-run] <file or folder> ...
 */
import * as fs from 'fs'
import * as path from 'path'
import { convertToFormat2 } from './format-2'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const targets = args.filter(a => a !== '--dry-run')
if (targets.length === 0) {
  console.error('Usage: npx tsx scripts/convert-to-format-2.ts [--dry-run] <file or folder> ...')
  process.exit(1)
}

function projectFiles(target: string): string[] {
  if (!fs.statSync(target).isDirectory()) return [target]
  return fs.readdirSync(target, { recursive: true, encoding: 'utf8' })
    .filter(f => /\.(rotera|json)$/.test(f))
    .map(f => path.join(target, f))
}

for (const file of targets.flatMap(projectFiles)) {
  const text = fs.readFileSync(file, 'utf8')
  const source = JSON.parse(text) as { formatVersion?: number; worldPoints?: unknown; viewpoints?: unknown }
  if (!Array.isArray(source.worldPoints) || !Array.isArray(source.viewpoints)) {
    console.log(`${file}: skipped, not a project`)
    continue
  }
  if (source.formatVersion === 2) {
    console.log(`${file}: skipped, already format 2`)
    continue
  }
  const { project, report } = convertToFormat2(source)
  if (!dryRun) {
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    fs.writeFileSync(file, JSON.stringify(project, null, 2).replace(/\n/g, eol) + (text.endsWith('\n') ? eol : ''))
  }
  const details = [
    report.kind,
    report.mirroredAxis && `world ${report.mirroredAxis} mirrored`,
    report.locksMirrored && 'locks mirrored too',
    report.medianError !== undefined && `median ${report.medianError.toFixed(2)} px`,
    ...report.notes,
  ].filter(Boolean)
  console.log(`${file}: ${details.join(', ')}`)
}
