import { Project } from '../entities/project'
import { Serialization } from '../entities/Serialization'

export function saveProjectToJson(project: Project): string {
  return Serialization.serialize(project)
}

export function loadProjectFromJson(json: string): Project {
  return Serialization.deserialize(json)
}
