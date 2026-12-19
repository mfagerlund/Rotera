import { Project } from '../entities/project'
import { importRoteraText } from './storage/rotera-file'
import { createProject, entriesUnder } from './storage/project-storage'
import { workspace } from './storage/workspace'

export interface ExampleProject {
  id: string
  name: string
  description: string
  file: string
  difficulty: 'beginner' | 'intermediate' | 'advanced'
  concepts: string[]
}

export interface ExampleManifest {
  version: string
  examples: ExampleProject[]
}

const EXAMPLES_BASE_URL = '/examples'
const EXAMPLES_FOLDER = 'Examples/'

export class ExampleProjectService {
  private static cachedManifest: ExampleManifest | null = null

  /**
   * Fetch the examples manifest from the server
   */
  static async getManifest(): Promise<ExampleManifest> {
    if (this.cachedManifest) {
      return this.cachedManifest
    }

    const response = await fetch(`${EXAMPLES_BASE_URL}/index.json`)
    if (!response.ok) {
      throw new Error(`Failed to fetch examples manifest: ${response.statusText}`)
    }

    this.cachedManifest = await response.json()
    return this.cachedManifest!
  }

  /**
   * Fetch an example and import it like an opened .rotera file: images become blobs.
   */
  static async fetchExample(example: ExampleProject): Promise<Project> {
    const response = await fetch(`${EXAMPLES_BASE_URL}/${example.file}`)
    if (!response.ok) {
      throw new Error(`Failed to fetch example ${example.name}: ${response.statusText}`)
    }
    return importRoteraText(await response.text())
  }

  /**
   * Import a single example into the Examples folder
   */
  static async importExample(example: ExampleProject): Promise<void> {
    const project = await this.fetchExample(example)
    await createProject(workspace, EXAMPLES_FOLDER, project)
  }

  /**
   * Import multiple examples
   */
  static async importExamples(
    examples: ExampleProject[],
    onProgress?: (current: number, total: number) => void
  ): Promise<{ success: number; failed: number; errors: string[] }> {
    const result = { success: 0, failed: 0, errors: [] as string[] }

    for (let i = 0; i < examples.length; i++) {
      const example = examples[i]
      onProgress?.(i + 1, examples.length)

      try {
        await this.importExample(example)
        result.success++
      } catch (error) {
        result.failed++
        result.errors.push(`${example.name}: ${error instanceof Error ? error.message : 'Unknown error'}`)
      }
    }

    return result
  }

  /**
   * Names of the projects already in the Examples folder
   */
  static getImportedExampleNames(): Set<string> {
    return new Set(entriesUnder(workspace.entries.get(), EXAMPLES_FOLDER).map(entry => entry.name))
  }
}
