// Moving the projects made signed out (this browser's own store) into the account.

import type { DocstoreWorkspace } from '../../docstore/browser/workspace.ts'
import { dirOf } from '../../docstore/core/paths.ts'
import type { LocalClient } from './local-client'
import { createProject, projectFromContent } from './project-storage'

/**
 * Copy every device project into the account, images first, then delete the device copies the
 * server confirmed. A write that was only queued keeps its device copy. Returns how many came across.
 */
export async function copyDeviceProjects(local: LocalClient, cloud: DocstoreWorkspace): Promise<number> {
  let copied = 0
  for (const entry of await local.manifest()) {
    try {
      const doc = await local.read(entry.path)
      if (!doc) continue
      const project = projectFromContent(doc.content, entry.path)
      for (const vp of project.viewpoints) {
        if (vp.imageHash) await cloud.putBlob(await local.getBlob(vp.imageHash))
      }
      const { result } = await createProject(cloud, dirOf(entry.path), project)
      if (result.ok !== true) continue
      await local.remove(entry.path)
      copied++
    } catch (error) {
      console.error(`Failed to copy project "${entry.path}" to the account:`, error)
    }
  }
  return copied
}
