import type { EditorDocument, Layer, LayerFilters } from '../types/document';
import type { BlendMode } from '../types/tools';
import type { PsBridgeOptions } from '../types/workspace';
import { compositeArtboard, getRenderCanvas } from '../engine/compositing';
import { bakeRotation } from '../engine/layerRender';
import { isDefaultFilters } from '../engine/filters';
import { hexToRgb } from '../engine/canvasUtils';
import { FOOTER, HEADER, HELPERS, jsStr } from './psScriptRuntime';

/**
 * Photoshop Bridge: genera script ExtendScript (.jsx, ES3) eseguibili in Adobe Photoshop
 * (File › Script › Sfoglia…) per batch, esportazione livelli, ricostruzione documento e regolazioni.
 */

const PS_BLEND: Record<BlendMode, string> = {
  normal: 'NORMAL',
  multiply: 'MULTIPLY',
  screen: 'SCREEN',
  overlay: 'OVERLAY',
  darken: 'DARKEN',
  lighten: 'LIGHTEN',
  'color-dodge': 'COLORDODGE',
  'color-burn': 'COLORBURN',
  'hard-light': 'HARDLIGHT',
  'soft-light': 'SOFTLIGHT',
  difference: 'DIFFERENCE',
  exclusion: 'EXCLUSION',
  hue: 'HUE',
  saturation: 'SATURATION',
  color: 'COLORBLEND',
  luminosity: 'LUMINOSITY',
};

/** Regolazioni PhotoForge -> comandi Photoshop sul livello attivo. */
export function adjustmentsToJsx(f: LayerFilters, target = 'app.activeDocument.activeLayer'): string {
  const lines: string[] = [];
  if (f.brightness || f.contrast) lines.push(`${target}.adjustBrightnessContrast(${Math.round(f.brightness)}, ${Math.round(f.contrast)});`);
  if (f.hue || f.saturation) lines.push(`pf_hueSat(${Math.round(f.hue)}, ${Math.round(f.saturation)}, 0);`);
  if (f.vibrance) lines.push(`pf_hueSat(0, ${Math.round(f.vibrance * 0.6)}, 0); // vividezza approssimata`);
  if (f.grayscale >= 50) lines.push(`${target}.desaturate();`);
  if (f.sepia)
    lines.push(
      `(function () { var c = new SolidColor(); c.rgb.red = 172; c.rgb.green = 122; c.rgb.blue = 51; ${target}.photoFilter(c, ${Math.round(f.sepia)}, true); })(); // seppia`,
    );
  if (f.invert) lines.push(`${target}.invert();`);
  if (f.blur > 0) lines.push(`${target}.applyGaussianBlur(${f.blur.toFixed(1)});`);
  if (f.sharpen > 0) lines.push(`${target}.applyUnSharpMask(${Math.round(f.sharpen * 2)}, 1.0, 0);`);
  if (f.threshold > 0) lines.push(`${target}.threshold(${Math.round(f.threshold)});`);
  if (!lines.length) lines.push('// nessuna regolazione attiva sul livello in PhotoForge');
  return lines.join('\n');
}

function batchScript(o: PsBridgeOptions, f: LayerFilters | null): string {
  return `${HEADER('Batch: elaborazione cartella')}${HELPERS}
var input = ${o.inputFolder ? `new Folder(${jsStr(o.inputFolder)})` : "Folder.selectDialog('Seleziona la cartella di input')"};
var output = ${o.outputFolder ? `new Folder(${jsStr(o.outputFolder)})` : "Folder.selectDialog('Seleziona la cartella di output')"};
if (input && output && input.fsName === output.fsName) {
  alert('La cartella di output deve essere diversa da quella di input: gli originali verrebbero sovrascritti.');
} else if (input && output) {
  if (!output.exists) output.create();
  var files = input.getFiles(/\\.(jpe?g|png|tiff?|psd|webp|bmp|gif)$/i);
  var done = 0;
  var failed = [];
  for (var i = 0; i < files.length; i++) {
    if (!(files[i] instanceof File)) continue;
    var doc = app.open(files[i]);
    try {
      ${o.flatten ? 'doc.flatten();' : ''}
      pf_fitSize(doc, ${o.maxSize || 0});
      ${o.includeAdjustments && f ? adjustmentsToJsx(f).replace(/\n/g, '\n      ') : ''}
      var base = doc.name.replace(/\\.[^\\.]+$/, '');
      pf_save(doc, pf_uniqueFile(output, base, '${o.format}'), '${o.format}', ${o.quality});
      done++;
    } catch (e) {
      failed.push(files[i].name + ': ' + e);
    }
    doc.close(SaveOptions.DONOTSAVECHANGES);
  }
  alert('PhotoForge batch completato: ' + done + ' file elaborati.' + (failed.length ? '\\n' + failed.length + ' errori:\\n' + failed.slice(0, 10).join('\\n') : ''));
}
${FOOTER}`;
}

function exportLayersScript(o: PsBridgeOptions): string {
  return `${HEADER('Esporta ogni livello come file separato')}${HELPERS}
if (app.documents.length === 0) { alert('Apri un documento prima di eseguire lo script.'); }
else {
  var src = app.activeDocument;
  var output = ${o.outputFolder ? `new Folder(${jsStr(o.outputFolder)})` : "Folder.selectDialog('Cartella di destinazione')"};
  if (output) {
    if (!output.exists) output.create();
    var layers = [];
    function collect(set) { for (var i = 0; i < set.artLayers.length; i++) layers.push(set.artLayers[i]); for (var j = 0; j < set.layerSets.length; j++) collect(set.layerSets[j]); }
    collect(src);
    for (var k = 0; k < layers.length; k++) {
      app.activeDocument = src;
      var tmp = app.documents.add(src.width, src.height, src.resolution, 'pf_tmp', NewDocumentMode.RGB, DocumentFill.TRANSPARENT);
      app.activeDocument = src;
      layers[k].duplicate(tmp, ElementPlacement.PLACEATBEGINNING);
      app.activeDocument = tmp;
      tmp.activeLayer.visible = true;
      ${o.flatten ? 'tmp.trim(TrimType.TRANSPARENT);' : ''}
      pf_fitSize(tmp, ${o.maxSize || 0});
      var safe = layers[k].name.replace(/[^\\w\\-]+/g, '_');
      pf_save(tmp, new File(output + '/' + (k + 1) + '_' + safe + '.${o.format}'), '${o.format}', ${o.quality});
      tmp.close(SaveOptions.DONOTSAVECHANGES);
    }
    alert('Esportati ' + layers.length + ' livelli.');
  }
}
${FOOTER}`;
}

/** Livello PhotoForge -> comandi Photoshop. Il testo resta modificabile se non ha maschera attiva. */
function layerToJsx(l: Layer, ox: number, oy: number, container: string): string {
  const common = (v: string) =>
    `${v}.opacity = ${Math.round(l.opacity * 100)}; ${v}.blendMode = BlendMode.${PS_BLEND[l.blendMode]}; ${v}.visible = ${l.visible};${l.clipped ? ` ${v}.grouped = true;` : ''}`;
  if (l.type === 'text' && l.text && !(l.mask && l.maskEnabled) && isDefaultFilters(l.filters)) {
    const [r, g, b] = hexToRgb(l.text.color);
    const add = container === 'doc' ? 'doc.activeLayer = doc.layers[0]; var t = doc.artLayers.add();' : `var t = ${container}.artLayers.add(); t.move(${container}, ElementPlacement.PLACEATBEGINNING);`;
    return `(function(){
  ${add} t.kind = LayerKind.TEXT; t.name = ${jsStr(l.name)};
  var ti = t.textItem; ti.contents = ${jsStr(l.text.text.replace(/\n/g, '\r'))};
  ti.size = UnitValue(${l.text.fontSize}, 'pt');
  var c = new SolidColor(); c.rgb.red = ${r}; c.rgb.green = ${g}; c.rgb.blue = ${b}; ti.color = c;
  ti.justification = Justification.${l.text.align === 'center' ? 'CENTER' : l.text.align === 'right' ? 'RIGHT' : 'LEFT'};
  ti.position = [UnitValue(${Math.round(l.x - ox)}, 'px'), UnitValue(${Math.round(l.y - oy + l.text.fontSize)}, 'px')];
  ${common('t')}
  ${l.rotation ? `t.rotate(${((l.rotation * 180) / Math.PI).toFixed(2)}, AnchorPosition.MIDDLECENTER);` : ''}
})();`;
  }
  // pixel finali: filtri e maschera attiva applicati, poi rotazione
  const baked = bakeRotation({ ...l, canvas: getRenderCanvas(l) });
  const b64 = baked.canvas.toDataURL('image/png').split(',')[1];
  return `(function(){
  var lyr = pf_placeBase64Png(doc, ${jsStr(b64)}, ${jsStr(l.name)}, ${Math.round(baked.x - ox)}, ${Math.round(baked.y - oy)});
  ${container !== 'doc' ? `lyr.move(${container}, ElementPlacement.PLACEATBEGINNING);` : ''}
  ${common('lyr')}
})();`;
}

/** Ricostruisce la prima tavola dal basso verso l'alto: ogni gruppo nasce quando compare il suo primo livello. */
function rebuildScript(doc: EditorDocument): string {
  const ab = doc.artboards[0];
  const parts: string[] = [];
  const sets = new Map<string, string>();
  for (const l of doc.layers) {
    if (l.artboardId && l.artboardId !== ab.id) continue;
    const g = l.groupId ? doc.groups.find((gg) => gg.id === l.groupId) : undefined;
    if (g && !sets.has(g.id)) {
      const v = `set${sets.size}`;
      sets.set(g.id, v);
      parts.push(
        `doc.activeLayer = doc.layers[0]; var ${v} = doc.layerSets.add(); ${v}.name = ${jsStr(g.name)}; ${v}.opacity = ${Math.round(g.opacity * 100)}; ${v}.visible = ${g.visible}; ${v}.blendMode = BlendMode.${PS_BLEND[g.blendMode]};`,
      );
    }
    parts.push(layerToJsx(l, ab.x, ab.y, g ? (sets.get(g.id) as string) : 'doc'));
  }
  return `${HEADER(`Ricostruzione documento "${doc.name}"`)}${HELPERS}
var doc = app.documents.add(UnitValue(${ab.width}, 'px'), UnitValue(${ab.height}, 'px'), 72, ${jsStr(doc.name)}, NewDocumentMode.RGB, DocumentFill.TRANSPARENT);
${parts.join('\n')}
try { var first = doc.artLayers[doc.artLayers.length - 1]; if (first.name === 'Livello 1' || first.name === 'Layer 1') first.remove(); } catch (e) {}
alert('Documento ricostruito da PhotoForge: ${doc.layers.length} livelli.');
${FOOTER}`;
}

function adjustmentsScript(f: LayerFilters): string {
  return `${HEADER('Applica le regolazioni PhotoForge al livello attivo')}${HELPERS}
if (app.documents.length === 0) { alert('Apri un documento prima di eseguire lo script.'); }
else {
${adjustmentsToJsx(f)}
}
${FOOTER}`;
}

export function generatePsScript(o: PsBridgeOptions, doc: EditorDocument, filters: LayerFilters | null): string {
  switch (o.kind) {
    case 'batch-convert':
      return batchScript(o, filters);
    case 'export-layers':
      return exportLayersScript(o);
    case 'rebuild-document':
      return rebuildScript(doc);
    case 'apply-adjustments':
      return adjustmentsScript(filters ?? ({} as LayerFilters));
  }
}

/** Preset JSON riutilizzabile (anche dallo script CLI scripts/batch-process.mjs). */
export function generatePreset(o: PsBridgeOptions, filters: LayerFilters | null): string {
  return JSON.stringify(
    {
      generator: 'PhotoForge Studio Pro',
      createdAt: new Date().toISOString(),
      action: o.kind,
      format: o.format === 'tif' ? 'png' : o.format,
      quality: Math.round((o.quality / 12) * 100),
      maxSize: o.maxSize,
      adjustments: o.includeAdjustments ? filters : null,
    },
    null,
    2,
  );
}

/** Anteprima PNG base64 della tavola (per il pacchetto). */
export function previewDataUrl(doc: EditorDocument): string {
  return compositeArtboard(doc, doc.artboards[0]).toDataURL('image/png');
}
