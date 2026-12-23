// State and handlers for the project browser. Projects are docstore documents addressed by path;
// folders are the path prefixes they share, plus the empty folders created in this session.
import { useState, useEffect, useMemo, useCallback } from 'react'
import JSZip from 'jszip'
import type { DocEntry } from '../../docstore/core/types.ts'
import { dirOf, joinPath, nameOf, type Folder } from '../../docstore/core/paths.ts'
import { workspace, useStore } from '../../services/storage/workspace'
import {
  createProject,
  entriesUnder,
  moveFolder,
  moveProject,
  openProject,
  projectStats,
  removeFolder,
  saveProject,
  type ProjectStats,
} from '../../services/storage/project-storage'
import { exportRoteraText, importRoteraText } from '../../services/storage/rotera-file'
import { SessionStore } from '../../services/session-store'
import { optimizeProject } from '../../optimization/optimize-project'

export interface BatchOptimizationResult {
  error: number | null
  rmsReprojectionError?: number
  converged: boolean
  solveTimeMs: number
  errorMessage?: string
}

export interface FolderStats {
  projectCount: number
  minRms: number | null
  maxRms: number | null
  avgRms: number | null
}

/** What is being renamed inline: a folder (path ends in "/") or a project. */
export interface EditingItem {
  type: 'folder' | 'project'
  path: string
  name: string
}

export type Confirm = (message: string, options?: { variant?: 'primary' | 'danger'; showMessage?: boolean; confirmLabel?: string; cancelLabel?: string }) => Promise<boolean>

const PULSE_MS = 1500
const safeName = (name: string) => name.replace(/[<>:"/\\|?*]/g, '_')
const yieldToUi = () => new Promise(resolve => setTimeout(resolve, 0))

function summarize(paths: string[], rms: (path: string) => number | undefined): FolderStats {
  const values = paths.map(rms).filter((v): v is number => v !== undefined)
  if (values.length === 0) return { projectCount: paths.length, minRms: null, maxRms: null, avgRms: null }
  return {
    projectCount: paths.length,
    minRms: Math.min(...values),
    maxRms: Math.max(...values),
    avgRms: values.reduce((a, b) => a + b, 0) / values.length,
  }
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export const formatDate = (iso: string) => {
  const date = new Date(iso)
  const days = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24))
  if (days === 0) return 'Today ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return date.toLocaleDateString()
}

export const useProjectBrowser = (confirm: Confirm) => {
  const entries = useStore(workspace.entries)
  const currentFolder = useStore(workspace.folder)
  const contents = useStore(workspace.contents)
  const status = useStore(workspace.status)
  const [lastOpenedPath] = useState<string | null>(() => SessionStore.getLastOpenedPath())
  const [emptyFolders, setEmptyFolders] = useState<Set<string>>(new Set())
  const [stats, setStats] = useState<Map<string, ProjectStats | null>>(new Map())
  const [editingItem, setEditingItem] = useState<EditingItem | null>(null)
  const [newFolderName, setNewFolderName] = useState('')
  const [isCreatingFolder, setIsCreatingFolder] = useState(false)
  const [draggedPath, setDraggedPath] = useState<string | null>(null)
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null)
  const [moveModalProject, setMoveModalProject] = useState<DocEntry | null>(null)
  const [copyModalProject, setCopyModalProject] = useState<DocEntry | null>(null)
  const [copyName, setCopyName] = useState('')
  const [showExportModal, setShowExportModal] = useState(false)
  const [exportExcludeImages, setExportExcludeImages] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [batchResults, setBatchResults] = useState<Map<string, BatchOptimizationResult>>(new Map())
  const [isBatchOptimizing, setIsBatchOptimizing] = useState(false)
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0 })
  const [optimizingPath, setOptimizingPath] = useState<string | null>(null)
  const [queuedPaths, setQueuedPaths] = useState<Set<string>>(new Set())
  const [justCompleted, setJustCompleted] = useState<Set<string>>(new Set())
  const [showImportModal, setShowImportModal] = useState(false)
  const [isImportingFolder, setIsImportingFolder] = useState(false)
  const [importProgress, setImportProgress] = useState({ current: 0, total: 0, errors: 0 })

  const report = useCallback((message: string) => {
    void confirm(message, { showMessage: true, confirmLabel: 'OK', cancelLabel: 'Close' })
  }, [confirm])

  // The folder the session last showed, once; afterwards remember every change.
  useEffect(() => {
    workspace.navigate(SessionStore.getFolder())
  }, [])
  useEffect(() => {
    SessionStore.setFolder(currentFolder)
  }, [currentFolder])

  // Counts and stored RMS for every project whose content is cached locally.
  useEffect(() => {
    let cancelled = false
    Promise.all(entries.map(async e => [e.path, await projectStats(workspace, e)] as const)).then(pairs => {
      if (!cancelled) setStats(new Map(pairs))
    })
    return () => { cancelled = true }
  }, [entries])

  const folders: Folder[] = useMemo(() => {
    const listed = new Set(contents.folders.map(f => f.path))
    const extra = Array.from(emptyFolders)
      .filter(path => dirOf(path.slice(0, -1)) === currentFolder && !listed.has(path))
      .map(path => ({ path, name: nameOf(path), count: 0 }))
    return [...contents.folders, ...extra].sort((a, b) => a.name.localeCompare(b.name))
  }, [contents.folders, emptyFolders, currentFolder])

  const projects = useMemo(() => [...contents.files].sort((a, b) => a.name.localeCompare(b.name)), [contents.files])
  const folderEntries = useMemo(() => entriesUnder(entries, currentFolder), [entries, currentFolder])
  const allFolders = useMemo(() => {
    const paths = new Set<string>(emptyFolders)
    for (const e of entries) {
      const parts = e.path.split('/').slice(0, -1)
      parts.forEach((_, i) => paths.add(parts.slice(0, i + 1).join('/') + '/'))
    }
    return Array.from(paths).sort()
  }, [entries, emptyFolders])

  const rmsOf = useCallback(
    (path: string) => batchResults.get(path)?.rmsReprojectionError ?? stats.get(path)?.rmsReprojectionError,
    [batchResults, stats],
  )
  const folderStats = useMemo(() => {
    const map = new Map<string, FolderStats>()
    for (const folder of folders) map.set(folder.path, summarize(entriesUnder(entries, folder.path).map(e => e.path), rmsOf))
    return map
  }, [folders, entries, rmsOf])

  const folderProgress = useMemo(() => {
    const map = new Map<string, { completed: number; total: number }>()
    if (!isBatchOptimizing) return map
    for (const folder of folders) {
      const paths = entriesUnder(entries, folder.path).map(e => e.path)
      map.set(folder.path, { completed: paths.filter(p => batchResults.has(p)).length, total: paths.length })
    }
    return map
  }, [isBatchOptimizing, folders, entries, batchResults])

  const pulse = (keys: string[]) => {
    setJustCompleted(prev => new Set([...prev, ...keys]))
    setTimeout(() => setJustCompleted(prev => {
      const next = new Set(prev)
      keys.forEach(k => next.delete(k))
      return next
    }), PULSE_MS)
  }

  const handleCreateFolder = () => {
    const name = safeName(newFolderName.trim())
    if (!name) return
    setEmptyFolders(prev => new Set(prev).add(joinPath(currentFolder, name) + '/'))
    setNewFolderName('')
    setIsCreatingFolder(false)
  }

  const handleRenameItem = async () => {
    if (!editingItem) return
    const item = editingItem
    setEditingItem(null)
    const name = safeName(item.name.trim())
    if (!name) return
    if (item.type === 'project') {
      if (name === nameOf(item.path)) return
      const outcome = await workspace.move(item.path, joinPath(dirOf(item.path), name))
      if (!outcome.ok) report(outcome.reason === 'taken' ? `"${name}" already exists.` : 'Rename failed: the project has unsaved changes pending.')
      return
    }
    const to = joinPath(dirOf(item.path.slice(0, -1)), name) + '/'
    if (to === item.path) return
    if (emptyFolders.has(item.path)) {
      setEmptyFolders(prev => {
        const next = new Set(prev)
        next.delete(item.path)
        return next.add(to)
      })
    }
    const failed = await moveFolder(workspace, item.path, to)
    if (failed.length > 0) report(`${failed.length} project(s) could not be moved:\n${failed.join('\n')}`)
  }

  const handleDeleteFolder = async (folder: Folder) => {
    const count = entriesUnder(entries, folder.path).length
    const message = count > 0 ? `Delete folder "${folder.name}" and its ${count} project(s)?` : `Delete folder "${folder.name}"?`
    if (!await confirm(message, { variant: 'danger' })) return
    setEmptyFolders(prev => new Set(Array.from(prev).filter(p => !p.startsWith(folder.path))))
    await removeFolder(workspace, folder.path)
  }

  const handleDeleteProject = async (entry: DocEntry) => {
    if (!await confirm(`Delete project "${entry.name}"?`, { variant: 'danger' })) return
    await workspace.remove(entry.path)
  }

  const handleMoveProject = async (path: string, folder: string) => {
    setMoveModalProject(null)
    if (!await moveProject(workspace, path, folder)) report('Move failed: the name is taken there, or the project has unsaved changes pending.')
  }

  const openCopyModal = (entry: DocEntry) => {
    setCopyModalProject(entry)
    setCopyName(`${entry.name} (copy)`)
  }

  const handleCopyProject = async () => {
    if (!copyModalProject || !copyName.trim()) return
    const source = copyModalProject
    setCopyModalProject(null)
    setCopyName('')
    const opened = await openProject(workspace, source.path)
    if (!opened) return
    opened.project.name = copyName.trim()
    await createProject(workspace, dirOf(source.path), opened.project)
  }

  const handleExportFolder = async () => {
    if (folderEntries.length === 0) return
    setIsExporting(true)
    try {
      const zip = new JSZip()
      for (const entry of folderEntries) {
        try {
          const opened = await openProject(workspace, entry.path)
          if (!opened) continue
          const dir = dirOf(entry.path).slice(currentFolder.length)
          zip.file(`${dir}${safeName(entry.name)}.rotera`, await exportRoteraText(opened.project, !exportExcludeImages))
        } catch (error) {
          console.error(`Failed to export project ${entry.path}:`, error)
        }
      }
      const rootName = currentFolder ? nameOf(currentFolder) : 'root'
      downloadBlob(await zip.generateAsync({ type: 'blob' }), `${rootName}-export.zip`)
      setShowExportModal(false)
    } catch (error) {
      report('Export failed: ' + (error as Error).message)
    } finally {
      setIsExporting(false)
    }
  }

  const handleImportFolder = async (file: File) => {
    setIsImportingFolder(true)
    setImportProgress({ current: 0, total: 0, errors: 0 })
    try {
      const zip = await JSZip.loadAsync(file)
      const files = Object.keys(zip.files).filter(name => /\.(rotera|json)$/.test(name) && !zip.files[name].dir)
      if (files.length === 0) {
        report('No project files found in the ZIP archive')
        return
      }
      let errors = 0
      for (let i = 0; i < files.length; i++) {
        setImportProgress({ current: i + 1, total: files.length, errors })
        try {
          const project = await importRoteraText(await zip.files[files[i]].async('string'))
          const dir = dirOf(files[i]).split('/').filter(Boolean).map(safeName).join('/')
          await createProject(workspace, dir ? joinPath(currentFolder, dir) + '/' : currentFolder, project)
        } catch (error) {
          console.error(`Failed to import ${files[i]}:`, error)
          errors++
        }
        await yieldToUi()
      }
      setShowImportModal(false)
      if (errors > 0) report(`Import complete: ${files.length - errors} projects imported, ${errors} failed`)
    } catch (error) {
      report('Import failed: ' + (error as Error).message)
    } finally {
      setIsImportingFolder(false)
      setImportProgress({ current: 0, total: 0, errors: 0 })
    }
  }

  const handleImportProject = async (file: File) => {
    try {
      await createProject(workspace, currentFolder, await importRoteraText(await file.text()))
    } catch (error) {
      report('Failed to import project: ' + (error as Error).message)
    }
  }

  /** Optimize every project under the current folder. Results show for this session; the projects are not changed. */
  const handleBatchOptimize = async () => {
    const paths = folderEntries.map(e => e.path)
    if (paths.length === 0) return
    setIsBatchOptimizing(true)
    setBatchResults(new Map())
    setQueuedPaths(new Set(paths))
    const results = new Map<string, BatchOptimizationResult>()
    for (let i = 0; i < paths.length; i++) {
      const path = paths[i]
      setBatchProgress({ current: i + 1, total: paths.length })
      setOptimizingPath(path)
      setQueuedPaths(prev => {
        const next = new Set(prev)
        next.delete(path)
        return next
      })
      const start = performance.now()
      try {
        const opened = await openProject(workspace, path)
        if (!opened) throw new Error('Project not found')
        const result = await optimizeProject(opened.project, {
          tolerance: 1e-6,
          maxIterations: 500,
          damping: 0.1,
          autoInitializeCameras: true,
          autoInitializeWorldPoints: true,
        })
        // Keep the solve, as the editor does, so the cards and folder stats still show it after a reload
        opened.project.lastRmsReprojectionError = result.rmsReprojectionError
        opened.project.lastMedianReprojectionError = result.medianReprojectionError
        await saveProject(opened.doc, opened.project)
        results.set(path, {
          error: result.residual,
          rmsReprojectionError: result.rmsReprojectionError,
          converged: result.converged,
          solveTimeMs: performance.now() - start,
          errorMessage: result.error ?? undefined,
        })
      } catch (error) {
        results.set(path, { error: null, converged: false, solveTimeMs: 0, errorMessage: error instanceof Error ? error.message : 'Unknown error' })
      }
      setBatchResults(new Map(results))
      pulse([path, ...folders.filter(f => path.startsWith(f.path)).map(f => f.path)])
      await yieldToUi()
    }
    setIsBatchOptimizing(false)
    setOptimizingPath(null)
    setQueuedPaths(new Set())
  }

  const handleDragStart = (e: React.DragEvent, entry: DocEntry) => {
    setDraggedPath(entry.path)
    e.dataTransfer.effectAllowed = 'move'
  }
  const handleDragEnd = () => {
    setDraggedPath(null)
    setDragOverFolder(null)
  }
  const handleDragOver = (e: React.DragEvent, folder: string) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDragOverFolder(folder)
  }
  const handleDragLeave = () => setDragOverFolder(null)
  const handleDrop = async (e: React.DragEvent, folder: string) => {
    e.preventDefault()
    setDragOverFolder(null)
    const path = draggedPath
    setDraggedPath(null)
    if (path) await handleMoveProject(path, folder)
  }

  return {
    folders,
    projects,
    currentFolder,
    breadcrumbs: workspace.breadcrumbs(),
    lastOpenedPath,
    isLoading: status.loading && entries.length === 0,
    editingItem,
    newFolderName,
    isCreatingFolder,
    draggedPath,
    dragOverFolder,
    moveModalProject,
    copyModalProject,
    copyName,
    allFolders,
    showExportModal,
    exportExcludeImages,
    isExporting,
    stats,
    batchResults,
    isBatchOptimizing,
    batchProgress,
    folderStats,
    totalProjectCount: folderEntries.length,
    optimizingPath,
    queuedPaths,
    justCompleted,
    folderProgress,
    showImportModal,
    isImportingFolder,
    importProgress,

    setEditingItem,
    setNewFolderName,
    setIsCreatingFolder,
    setMoveModalProject,
    setCopyModalProject,
    setCopyName,
    setShowExportModal,
    setShowImportModal,
    setExportExcludeImages,

    handleCreateFolder,
    handleRenameItem,
    handleDeleteFolder,
    handleDeleteProject,
    handleMoveProject,
    handleCopyProject,
    openCopyModal,
    handleExportFolder,
    handleImportFolder,
    handleImportProject,
    handleBatchOptimize,
    handleDragStart,
    handleDragEnd,
    handleDragOver,
    handleDragLeave,
    handleDrop,
  }
}
