// Optimization panel - works with ENTITIES only
// NO DTOs

import React, { useMemo } from 'react'
import { observer } from 'mobx-react-lite'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faBolt, faGear, faStop, faClipboard, faSlidersH } from '@fortawesome/free-solid-svg-icons'
import { Project } from '../entities/project'
import FloatingWindow, { HeaderButton } from './FloatingWindow'
import type { ISelectable } from '../types/selectable'
import { optimizationLogs } from '../optimization/optimize-project'
import { OptimizationStatus } from './OptimizationPanel/OptimizationStatus'
import { OptimizationSettings } from './OptimizationPanel/OptimizationSettings'
import { OptimizationResults } from './OptimizationPanel/OptimizationResults'
import { useOptimizationPanel } from './OptimizationPanel/useOptimizationPanel'

interface OptimizationPanelProps {
  isOpen: boolean
  onClose: () => void
  project: Project
  onOptimizationComplete: (success: boolean, message: string) => void
  onSelect?: (entity: ISelectable) => void
  onHover?: (entity: ISelectable | null) => void
  isSelected?: (entity: ISelectable) => boolean
  /** If true, automatically start optimization when panel opens */
  autoStart?: boolean
  /** Counter that triggers optimization when incremented (used by toolbar button) */
  optimizeTrigger?: number
}

export const OptimizationPanel: React.FC<OptimizationPanelProps> = observer(({
  isOpen,
  onClose,
  project,
  onOptimizationComplete,
  onSelect,
  onHover,
  isSelected,
  autoStart = false,
  optimizeTrigger
}) => {
  const {
    isOptimizing,
    settings,
    results,
    showAdvanced,
    pnpResults,
    statusMessage,
    bestError,
    candidateProgress,
    stats,
    canOptimize,
    handleOptimize,
    handleStop,
    handleFineTune,
    handleSettingChange,
    resetToDefaults,
    toggleAdvanced
  } = useOptimizationPanel({
    project,
    isOpen,
    autoStart,
    optimizeTrigger,
    onOptimizationComplete
  })

  const headerButtons: HeaderButton[] = useMemo(() => [
    {
      icon: <FontAwesomeIcon icon={faBolt} />,
      label: 'Optimize',
      onClick: handleOptimize,
      disabled: !canOptimize() || isOptimizing,
      title: 'Run bundle adjustment optimization',
      className: 'btn-optimize'
    },
    {
      icon: <FontAwesomeIcon icon={faSlidersH} />,
      label: 'Fine-Tune',
      onClick: handleFineTune,
      disabled: !canOptimize() || isOptimizing,
      title: 'Fine-tune optimization for improved accuracy',
      className: 'btn-fine-tune'
    },
    {
      icon: <FontAwesomeIcon icon={faStop} />,
      onClick: handleStop,
      disabled: !isOptimizing,
      title: 'Stop optimization (may take a moment to respond)'
    },
    {
      icon: <FontAwesomeIcon icon={faGear} />,
      onClick: toggleAdvanced,
      disabled: isOptimizing,
      title: 'Toggle settings'
    },
    {
      icon: <FontAwesomeIcon icon={faClipboard} />,
      onClick: () => {
        const logText = optimizationLogs.join('\n')
        navigator.clipboard.writeText(logText)
      },
      disabled: isOptimizing,
      title: 'Copy optimization logs to clipboard'
    }
  ], [handleOptimize, handleFineTune, canOptimize, isOptimizing, handleStop, toggleAdvanced])

  return (
    <FloatingWindow
      title="Optimization"
      isOpen={isOpen}
      onClose={onClose}
      width={530}
      maxHeight={600}
      storageKey="optimization-panel"
      showOkCancel={false}
      headerButtons={headerButtons}
    >
    <div className="optimization-panel">
      <OptimizationStatus
        stats={stats}
        isOptimizing={isOptimizing}
        statusMessage={statusMessage}
        bestError={bestError}
        candidateProgress={candidateProgress}
      />

      {showAdvanced && (
        <OptimizationSettings
          settings={settings}
          onSettingChange={handleSettingChange}
          onResetToDefaults={resetToDefaults}
          project={project}
        />
      )}

      <OptimizationResults
        project={project}
        pnpResults={pnpResults}
        results={results}
        onSelect={onSelect}
        onHover={onHover}
        isSelected={isSelected}
      />
    </div>
    </FloatingWindow>
  )
})

export default OptimizationPanel
