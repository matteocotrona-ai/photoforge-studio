import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useEditorStore } from '../state/useEditorStore';
import { CanvasViewport } from './CanvasViewport';
import { DocumentTab } from './DocumentTab';
import { HeaderBar } from './HeaderBar';
import { LeftToolbar } from './LeftToolbar';
import { ExportModal } from './modals/ExportModal';
import { ImageSizeModal } from './modals/ImageSizeModal';
import { NewDocumentModal } from './modals/NewDocumentModal';
import { PhotoshopExportModal } from './modals/PhotoshopExportModal';
import { OptionsBar } from './OptionsBar';
import { RightSidebar } from './RightSidebar';
import { StatusBar } from './StatusBar';
import { Toasts } from './ui/Toasts';

/**
 * Struttura dell'area di lavoro di Photoshop, fissa a 100vw × 100vh: menu, barra opzioni, strumenti
 * a sinistra, scheda del documento e canvas al centro, pannelli a destra, barra di stato.
 */

function ActiveModal() {
  const modal = useEditorStore((s) => s.modal);
  if (modal === 'new') return <NewDocumentModal />;
  if (modal === 'export') return <ExportModal />;
  if (modal === 'photoshop') return <PhotoshopExportModal />;
  if (modal === 'image-size') return <ImageSizeModal key="image" mode="image" />;
  if (modal === 'canvas-size') return <ImageSizeModal key="canvas" mode="canvas" />;
  return null;
}

export default function App() {
  useKeyboardShortcuts();
  return (
    <div className="w-screen h-screen overflow-hidden flex flex-col bg-ws text-fg text-[12px]">
      <HeaderBar />
      <OptionsBar />
      <div className="flex-1 min-h-0 flex">
        <LeftToolbar />
        <main className="relative flex-1 min-w-0 flex flex-col" aria-label="Documento">
          <DocumentTab />
          <CanvasViewport />
          <Toasts />
        </main>
        <RightSidebar />
      </div>
      <StatusBar />
      <ActiveModal />
    </div>
  );
}
