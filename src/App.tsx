import { useState, useEffect, useCallback } from 'react'
import MainLayout from './components/MainLayout'
import { ProjectBrowser } from './components/ProjectBrowser'
import { ProjectNameModal } from './components/ProjectNameModal'
import { Project } from './entities/project'
import { loadProject, getProject } from './store/project-store'
import { SessionStore } from './services/session-store'
import { useStore, workspace } from './services/storage/workspace'
import { createProject, openProject } from './services/storage/project-storage'
import type { OpenDocument } from './docstore/browser/workspace.ts'
import { SignInScreen } from './components/storage/StorageUi'
import { HelpLabelsOverlay } from './components/HelpLabels/HelpLabelsOverlay'
import { ViteConnectionStatus } from './components/ViteConnectionStatus'
import './styles/rotera.css'
import './styles/enhanced-workspace.css'
import './styles/workspace.css'
import './styles/project-browser.css'
import './styles/about-modal.css'
import './styles/help-labels.css'

function App() {
  const status = useStore(workspace.status)
  const [doc, setDoc] = useState<OpenDocument | null>(null)
  const [isInitializing, setIsInitializing] = useState(true)
  const [showNameModal, setShowNameModal] = useState(false)

  const showDocument = useCallback((next: OpenDocument, project: Project) => {
    loadProject(project)
    SessionStore.setProjectPath(next.path)
    setDoc(next)
  }, [])

  useEffect(() => {
    const init = async () => {
      await workspace.start()
      const path = SessionStore.getProjectPath()
      if (path && workspace.status.get().user) {
        const opened = await openProject(workspace, path).catch(() => null)
        if (opened) showDocument(opened.doc, opened.project)
        else SessionStore.setProjectPath(null)
      }
      setIsInitializing(false)
    }
    void init()
    return () => workspace.stop()
  }, [showDocument])

  // Signing out closes whatever was open.
  useEffect(() => {
    if (!status.user) setDoc(null)
  }, [status.user])

  // Pull what other devices changed when the tab comes back.
  useEffect(() => {
    const onFocus = () => { void workspace.refresh() }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])

  const handleOpenProject = useCallback(async (path: string) => {
    const opened = await openProject(workspace, path)
    if (opened) showDocument(opened.doc, opened.project)
  }, [showDocument])

  const handleNameModalSubmit = useCallback(async (name: string) => {
    const project = Project.create(name)
    const created = await createProject(workspace, workspace.folder.get(), project)
    setShowNameModal(false)
    showDocument(created.doc, project)
  }, [showDocument])

  const handleReturnToBrowser = useCallback(() => {
    SessionStore.setProjectPath(null)
    setDoc(null)
    void workspace.refresh()
  }, [])

  useEffect(() => {
    document.title = doc ? `Rotera: ${getProject().name}` : 'Rotera'
  }, [doc])

  if (isInitializing) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100vh',
        background: '#1a1a1a',
        color: '#888'
      }}>
        Loading...
      </div>
    )
  }

  if (!status.user) {
    return <SignInScreen />
  }

  if (!doc) {
    return (
      <>
        <ViteConnectionStatus />
        <ProjectBrowser
          onOpenProject={handleOpenProject}
          onCreateProject={() => setShowNameModal(true)}
        />
        {showNameModal && (
          <ProjectNameModal
            isOpen={showNameModal}
            onSubmit={handleNameModalSubmit}
            onCancel={() => setShowNameModal(false)}
          />
        )}
        <HelpLabelsOverlay />
      </>
    )
  }

  return (
    <>
      <ViteConnectionStatus />
      <MainLayout
        document={doc}
        onDocumentChange={showDocument}
        onReturnToBrowser={handleReturnToBrowser}
      />
      <HelpLabelsOverlay />
    </>
  )
}

export default App
