import type { ToolId } from '../types/tools';
import { requestViewRender } from '../engine/canvasEngine';
import { getState } from '../state/useEditorStore';
import { brushHandlers } from './brushTools';
import { fillHandlers } from './fillAndColorTools';
import { moveHandlers, transformHandler } from './moveAndTransform';
import { retouchHandlers } from './retouchTools';
import { selectionHandlers } from './selectionTools';
import { overlay, resetOverlay } from './toolState';
import type { ToolHandler, ToolPointer } from './toolUtils';
import { commitTextEditing, vectorHandlers } from './vectorTools';
import { hand, viewHandlers } from './viewAndCropTools';

/** Registro strumenti: metadati, gruppi con scorciatoie e dispatch degli eventi puntatore. */

export interface ToolMeta {
  id: ToolId;
  label: string;
}

export interface ToolGroup {
  key: string; // lettera scorciatoia
  tools: ToolMeta[];
}

export const TOOL_GROUPS: ToolGroup[] = [
  { key: 'V', tools: [{ id: 'move', label: 'Strumento Sposta' }, { id: 'artboard', label: 'Tavola da disegno' }] },
  { key: 'M', tools: [{ id: 'marquee-rect', label: 'Selezione rettangolare' }, { id: 'marquee-ellipse', label: 'Selezione ellittica' }] },
  {
    key: 'L',
    tools: [
      { id: 'lasso', label: 'Lazo' },
      { id: 'lasso-poly', label: 'Lazo poligonale' },
      { id: 'lasso-magnetic', label: 'Lazo magnetico' },
    ],
  },
  { key: 'W', tools: [{ id: 'quick-select', label: 'Selezione rapida' }, { id: 'magic-wand', label: 'Bacchetta magica' }] },
  { key: 'C', tools: [{ id: 'crop', label: 'Taglierina (Ritaglia)' }, { id: 'slice', label: 'Sezione (Slice)' }] },
  { key: 'K', tools: [{ id: 'frame', label: 'Cornice' }] },
  { key: 'I', tools: [{ id: 'eyedropper', label: 'Contagocce' }, { id: 'ruler', label: 'Righello di misurazione' }] },
  { key: 'J', tools: [{ id: 'healing', label: 'Pennello correttivo' }, { id: 'patch', label: 'Toppa / Cerotto' }] },
  {
    key: 'B',
    tools: [
      { id: 'brush', label: 'Pennello' },
      { id: 'mixer-brush', label: 'Pennello miscela' },
      { id: 'history-brush', label: 'Pennello storia' },
    ],
  },
  { key: 'N', tools: [{ id: 'pencil', label: 'Matita' }] },
  { key: 'S', tools: [{ id: 'clone-stamp', label: 'Timbro clone' }] },
  { key: 'E', tools: [{ id: 'eraser', label: 'Gomma' }, { id: 'magic-eraser', label: 'Gomma magica' }] },
  { key: 'G', tools: [{ id: 'gradient', label: 'Sfumatura' }, { id: 'bucket', label: 'Secchiello' }] },
  { key: 'R', tools: [{ id: 'blur-tool', label: 'Sfoca' }] },
  {
    key: 'O',
    tools: [
      { id: 'dodge', label: 'Scherma' },
      { id: 'burn', label: 'Brucia' },
      { id: 'sponge', label: 'Spugna' },
    ],
  },
  { key: 'P', tools: [{ id: 'pen', label: 'Penna' }] },
  { key: 'T', tools: [{ id: 'text', label: 'Testo orizzontale' }] },
  { key: 'U', tools: [{ id: 'shape', label: 'Forme' }] },
  { key: 'H', tools: [{ id: 'hand', label: 'Mano' }] },
  { key: 'Z', tools: [{ id: 'zoom', label: 'Zoom' }] },
];

export function toolMeta(id: ToolId): ToolMeta & { key: string } {
  for (const g of TOOL_GROUPS) {
    const t = g.tools.find((tt) => tt.id === id);
    if (t) return { ...t, key: g.key };
  }
  return { id, label: id, key: '' };
}

export function groupOf(id: ToolId): ToolGroup | undefined {
  return TOOL_GROUPS.find((g) => g.tools.some((t) => t.id === id));
}

const lastInGroup: Record<string, ToolId> = {};

/** Seleziona uno strumento chiudendo le operazioni in sospeso. */
export function selectTool(id: ToolId): void {
  const s = getState();
  if (s.tool === id) return;
  if (s.textEditing) commitTextEditing();
  resetOverlay();
  const g = groupOf(id);
  if (g) lastInGroup[g.key] = id;
  s.setTool(id);
  requestViewRender();
}

/** Scorciatoia lettera: lettera = ultimo usato del gruppo; Shift = ciclo nel gruppo. */
export function selectToolByKey(key: string, cycle: boolean): boolean {
  const g = TOOL_GROUPS.find((gg) => gg.key === key.toUpperCase());
  if (!g) return false;
  const cur = getState().tool;
  const idx = g.tools.findIndex((t) => t.id === cur);
  if (cycle && idx >= 0) selectTool(g.tools[(idx + 1) % g.tools.length].id);
  else if (idx < 0) selectTool(lastInGroup[g.key] ?? g.tools[0].id);
  else if (cycle) selectTool(g.tools[0].id);
  return true;
}

const HANDLERS: Partial<Record<ToolId, ToolHandler>> = {
  ...moveHandlers,
  ...selectionHandlers,
  ...brushHandlers,
  ...retouchHandlers,
  ...fillHandlers,
  ...vectorHandlers,
  ...viewHandlers,
};

let active: ToolHandler | null = null;

function currentHandler(p?: ToolPointer): ToolHandler | null {
  const s = getState();
  if (s.spacePan || p?.button === 1) return hand;
  if (s.transform) return transformHandler;
  return HANDLERS[s.tool] ?? null;
}

export function dispatchPointer(kind: 'down' | 'move' | 'up' | 'hover' | 'dblclick', p: ToolPointer): void {
  const s = getState();
  if (kind === 'down') {
    if (s.textEditing && s.tool !== 'text') commitTextEditing();
    else if (s.textEditing) {
      commitTextEditing();
      return;
    }
    active = currentHandler(p);
    active?.down?.(p);
  } else if (kind === 'move') {
    active?.move?.(p);
  } else if (kind === 'up') {
    active?.up?.(p);
    active = null;
  } else if (kind === 'hover') {
    overlay.brushPos = { x: p.x, y: p.y };
    currentHandler(p)?.hover?.(p);
  } else {
    currentHandler(p)?.dblclick?.(p);
  }
  requestViewRender();
}

export function isDragging(): boolean {
  return active !== null;
}

export function toolEnter(): boolean {
  return currentHandler()?.enter?.() ?? false;
}

export function toolCancel(): boolean {
  return currentHandler()?.cancel?.() ?? false;
}

/** Strumenti che mostrano il cursore circolare dinamico del pennello. */
export const BRUSH_CURSOR_TOOLS: ToolId[] = [
  'brush',
  'pencil',
  'mixer-brush',
  'history-brush',
  'eraser',
  'healing',
  'clone-stamp',
  'blur-tool',
  'dodge',
  'burn',
  'sponge',
  'quick-select',
];
