/**
 * Rewrites .rotera files (or exported project .json files) of an older format in the current one, in place.
 * See format-2.ts, format-3.ts, format-4.ts, format-5.ts and format-6.ts for what changes. Files already in the current format are skipped.
 *
 * Usage: npx tsx scripts/convert-project-format.ts [--dry-run] <file or folder> ...
 */
import * as fs from 'fs'
import * as path from 'path'
import { CURRENT_FORMAT_VERSION, type ProjectDto } from '../src/entities/project/ProjectDto'
import { convertToFormat2 } from './format-2'
import { convertToFormat3, type Format3Dto } from './format-3'
import { convertToFormat4, type Format4Dto } from './format-4'
import { convertToFormat5, type Format5Dto } from './format-5'
import { convertToFormat6 } from './format-6'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const targets = args.filter(a => a !== '--dry-run')
if (targets.length === 0) {
  console.error('Usage: npx tsx scripts/convert-project-format.ts [--dry-run] <file or folder> ...')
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
  if (source.formatVersion === CURRENT_FORMAT_VERSION) {
    console.log(`${file}: skipped, already format ${CURRENT_FORMAT_VERSION}`)
    continue
  }
  const version = source.formatVersion ?? 0
  const solution = version < 2 ? convertToFormat2(source) : null
  const { project: format3, notes } = version >= 3
    ? { project: source as Format3Dto, notes: [] }
    : convertToFormat3(solution?.project ?? source as ProjectDto)
  const format4 = version >= 4 ? source as Format4Dto : convertToFormat4(format3)
  const project = convertToFormat6(version >= 5 ? source as Format5Dto : convertToFormat5(format4))
  const report = solution?.report
  if (!dryRun) {
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    fs.writeFileSync(file, JSON.stringify(project, null, text.trimEnd().includes('\n') ? 2 : 0).replace(/\n/g, eol) + (text.endsWith('\n') ? eol : ''))
  }
  const details = [
    `format ${source.formatVersion ?? 0} -> ${CURRENT_FORMAT_VERSION}`,
    report?.kind,
    report?.mirroredAxis && `world ${report.mirroredAxis} mirrored`,
    report?.locksMirrored && 'locks mirrored too',
    report?.medianError !== undefined && `median ${report.medianError.toFixed(2)} px`,
    ...(report?.notes ?? []),
    ...notes,
    `world unit ${project.worldUnit}`,
  ].filter(Boolean)
  console.log(`${file}: ${details.join(', ')}`)
}
