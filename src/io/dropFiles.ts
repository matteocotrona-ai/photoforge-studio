import { layerAt } from '../tools/toolUtils';
import { getState } from '../state/useEditorStore';
import { addImageLayer, fileToCanvas, IMAGE_EXT, openFiles, placeInFrame } from './imageIO';

/**
 * File trascinati sul canvas, come in Photoshop: PSD e immagini vengono inseriti nel documento aperto
 * nel punto di rilascio (il PSD come Smart Object, un'immagine su una cornice la riempie); un progetto
 * .json chiede conferma prima di sostituire il documento.
 */
export async function handleDroppedFiles(files: File[], p: { x: number; y: number }): Promise<void> {
  const isDoc = (f: File) => /\.(psd|json)$/i.test(f.name);
  const docs = files.filter(isDoc);
  // i .psd arrivano spesso come image/vnd.adobe.photoshop: vanno esclusi dalle immagini
  const images = files.filter((f) => !isDoc(f) && (IMAGE_EXT.test(f.name) || f.type.startsWith('image/')));
  if (docs.length) await openFiles(docs, 'layer', p);
  const frameHit = layerAt(p, (l) => l.type === 'frame');
  for (const img of images) {
    try {
      const canvas = await fileToCanvas(img);
      if (frameHit && !frameHit.locked) placeInFrame(frameHit.id, canvas);
      else addImageLayer(canvas, img.name, p);
    } catch (err) {
      getState().toast('error', err instanceof Error ? err.message : 'Immagine non valida');
    }
  }
  const other = files.length - docs.length - images.length;
  if (other > 0) getState().toast('warning', `${other} ${other === 1 ? 'file ignorato' : 'file ignorati'}: formato non supportato. Trascina immagini, PSD o progetti .json.`);
}
