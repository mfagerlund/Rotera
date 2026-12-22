/**
 * The .rotera file format, and the one way in and out of it.
 *
 * Stored projects carry each image as a blob hash (`imageHash`). A .rotera
 * file is self-contained instead: each viewpoint carries its image inline as a
 * data URL in `url`. Opening a file, importing a zip, the examples and the
 * old-browser rescue all come in through `importRoteraText`; exporting a file
 * or a zip goes out through `exportRoteraText`.
 */
import { Project } from '../../entities/project'
import { Serialization, requireCurrentFormat } from '../../entities/Serialization'
import type { ProjectDto } from '../../entities/project/ProjectDto'
import type { ViewpointDto } from '../../entities/viewpoint/ViewpointDto'
import { blobToDataUrl, dataUrlToBlob, imageBlob, storeImage } from './images'

/** A viewpoint as a .rotera file holds it: the image inline, no hash. */
type FileViewpointDto = Omit<ViewpointDto, 'imageHash'> & { url?: string; imageHash?: string }

type FileProjectDto = Omit<ProjectDto, 'viewpoints'> & { viewpoints: FileViewpointDto[] }

/**
 * Parse a .rotera file, upload its images as blobs and return the project.
 * A viewpoint whose image is missing (an export without images) keeps an empty hash.
 */
export async function importRoteraText(text: string): Promise<Project> {
  const dto = JSON.parse(text) as FileProjectDto
  requireCurrentFormat(dto) // before any image is uploaded
  for (const viewpoint of dto.viewpoints) {
    const url = viewpoint.url ?? ''
    delete viewpoint.url
    viewpoint.imageHash = url.startsWith('data:') ? await storeImage(dataUrlToBlob(url)) : ''
  }
  return Serialization.deserialize(JSON.stringify(dto))
}

/** Write a project as a self-contained .rotera file, images embedded unless `includeImages` is false. */
export async function exportRoteraText(project: Project, includeImages = true): Promise<string> {
  const dto = JSON.parse(Serialization.serialize(project)) as FileProjectDto
  for (const viewpoint of dto.viewpoints) {
    const hash = viewpoint.imageHash ?? ''
    delete viewpoint.imageHash
    viewpoint.url = includeImages && hash ? await blobToDataUrl(await imageBlob(hash)) : ''
  }
  return JSON.stringify(dto, null, 2)
}
