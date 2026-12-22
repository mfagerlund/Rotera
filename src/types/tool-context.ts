import { VisibilitySettings } from './visibility'

export type ToolType = 'select' | 'line' | 'edgeCorner' | 'vanishingLine' | 'loop' | 'circle' | 'edge' | 'rectangle' | null

export interface ToolContext {
  activeTool: ToolType
  allowedEntityTypes: Set<keyof VisibilitySettings> | null
}

export const SELECT_TOOL_CONTEXT: ToolContext = {
  activeTool: 'select',
  allowedEntityTypes: null
}

export const LINE_TOOL_CONTEXT: ToolContext = {
  activeTool: 'line',
  allowedEntityTypes: new Set(['worldPoints'])
}

export const VANISHING_LINE_TOOL_CONTEXT: ToolContext = {
  activeTool: 'vanishingLine',
  allowedEntityTypes: new Set([])
}

export const EDGE_CORNER_TOOL_CONTEXT: ToolContext = {
  activeTool: 'edgeCorner',
  allowedEntityTypes: new Set([])
}

export const CIRCLE_TOOL_CONTEXT: ToolContext = {
  activeTool: 'circle',
  allowedEntityTypes: new Set([])
}

export const EDGE_TOOL_CONTEXT: ToolContext = {
  activeTool: 'edge',
  allowedEntityTypes: new Set([])
}

export const RECTANGLE_TOOL_CONTEXT: ToolContext = {
  activeTool: 'rectangle',
  allowedEntityTypes: new Set([])
}

export const LOOP_TOOL_CONTEXT: ToolContext = {
  activeTool: 'loop',
  allowedEntityTypes: new Set(['worldPoints', 'lines'])
}
