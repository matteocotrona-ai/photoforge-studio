import { Eraser as EraserIcon } from 'lucide-react';
import { useEditorStore } from '../state/useEditorStore';
import { toolMeta } from '../tools/toolRegistry';
import { TOOL_ICONS } from './LeftToolbar';
import { ArtboardOptions } from './options/ArtboardOptions';
import { CropOptions, MeasureOptions, MoveOptions, SliceOptions, TransformOptions, ViewOptions } from './options/MiscOptions';
import { FrameOptions, ShapeOptions, TextOptions } from './options/VectorOptions';
import { BrushOptions, GradientOptions, PencilOptions, RetouchOptions, SelectionOptions, ToleranceOptions } from './options/PaintOptions';
import { Divider } from './ui/Controls';

/** Barra opzioni dinamica: cambia in base allo strumento attivo (o alla trasformazione in corso). */

function ToolOptions() {
  const tool = useEditorStore((s) => s.tool);
  const transform = useEditorStore((s) => !!s.transform);
  if (transform) return <TransformOptions />;
  switch (tool) {
    case 'move':
      return <MoveOptions />;
    case 'artboard':
      return <ArtboardOptions />;
    case 'marquee-rect':
    case 'marquee-ellipse':
    case 'lasso':
    case 'lasso-poly':
    case 'lasso-magnetic':
    case 'quick-select':
    case 'magic-wand':
      return <SelectionOptions tool={tool} />;
    case 'brush':
    case 'eraser':
      return <BrushOptions />;
    case 'mixer-brush':
      return <BrushOptions mixer />;
    case 'history-brush':
      return <BrushOptions history />;
    case 'pencil':
      return <PencilOptions />;
    case 'magic-eraser':
      return <ToleranceOptions opacity />;
    case 'bucket':
      return <ToleranceOptions opacity sampleAll />;
    case 'gradient':
      return <GradientOptions />;
    case 'clone-stamp':
      return <RetouchOptions kind="clone" />;
    case 'healing':
      return <RetouchOptions kind="healing" />;
    case 'patch':
      return <RetouchOptions kind="patch" />;
    case 'blur-tool':
      return <RetouchOptions kind="blur" />;
    case 'dodge':
    case 'burn':
      return <RetouchOptions kind="tone" />;
    case 'sponge':
      return <RetouchOptions kind="sponge" />;
    case 'eyedropper':
      return <span className="text-muted">Clic: colore di primo piano · Alt+clic: colore di sfondo (campiona l’immagine composita)</span>;
    case 'ruler':
      return <MeasureOptions />;
    case 'pen':
      return <span className="text-muted">Clic: punto · trascina: maniglie Bézier · clic sul primo punto: chiudi · Ctrl+trascina: sposta punti/maniglie · Alt+clic: converti punto · Invio: termina</span>;
    case 'text':
      return <TextOptions />;
    case 'shape':
      return <ShapeOptions />;
    case 'frame':
      return <FrameOptions />;
    case 'crop':
      return <CropOptions />;
    case 'slice':
      return <SliceOptions />;
    case 'zoom':
    case 'hand':
      return <ViewOptions />;
    default:
      return null;
  }
}

export function OptionsBar() {
  const tool = useEditorStore((s) => s.tool);
  const editingMask = useEditorStore((s) => s.doc.layers.find((l) => l.id === s.activeLayerId)?.editingMask);
  const Icon = TOOL_ICONS[tool] ?? EraserIcon;
  return (
    <div role="region" aria-label="Opzioni dello strumento" className="h-9 shrink-0 bg-bar border-b border-line flex items-center gap-1.5 px-2 overflow-x-auto overflow-y-visible">
      <span className="flex items-center gap-1.5 pr-1 text-fg" title={toolMeta(tool).label}>
        <Icon size={16} strokeWidth={1.6} />
        <span className="font-medium whitespace-nowrap">{toolMeta(tool).label}</span>
      </span>
      <Divider />
      <ToolOptions />
      {editingMask && <span className="ml-auto px-2 py-0.5 rounded bg-accent/20 text-accent whitespace-nowrap">Modifica maschera: bianco = mostra · nero = nascondi</span>}
    </div>
  );
}
