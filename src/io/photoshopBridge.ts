import type { EditorDocument, Layer, LayerFilters } from '../types/document';
import type { BlendMode } from '../types/tools';
import type { PsBridgeOptions } from '../types/workspace';
import { compositeArtboard } from '../engine/compositing';
import { bakeRotation } from '../engine/layerRender';
import { applyFilters, isDefaultFilters } from '../engine/filters';
import { hexToRgb } from '../engine/canvasUtils';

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

const jsStr = (s: string) => JSON.stringify(s);

const HEADER = (title: string) => `#target photoshop
// ${title}
// Generato da PhotoForge Studio Pro il ${new Date().toLocaleString('it-IT')}
// Esecuzione: Photoshop › File › Script › Sfoglia... e seleziona questo file.
app.bringToFront();
var __prevUnits = app.preferences.rulerUnits;
app.preferences.rulerUnits = Units.PIXELS;
app.displayDialogs = DialogModes.NO;
`;

const FOOTER = `
app.preferences.rulerUnits = __prevUnits;
`;

const HELPERS = `
function pf_hueSat(h, s, l) {
  var desc = new ActionDescriptor();
  desc.putBoolean(charIDToTypeID('Clrz'), false);
  var list = new ActionList();
  var adj = new ActionDescriptor();
  adj.putInteger(charIDToTypeID('H   '), h);
  adj.putInteger(charIDToTypeID('Strt'), s);
  adj.putInteger(charIDToTypeID('Lght'), l);
  list.putObject(charIDToTypeID('Hst2'), adj);
  desc.putList(charIDToTypeID('Adjs'), list);
  executeAction(charIDToTypeID('HStr'), desc, DialogModes.NO);
}
function pf_fitSize(doc, maxSize) {
  if (!maxSize) return;
  var w = doc.width.as('px'), h = doc.height.as('px');
  var k = maxSize / Math.max(w, h);
  if (k < 1) doc.resizeImage(UnitValue(Math.round(w * k), 'px'), UnitValue(Math.round(h * k), 'px'), null, ResampleMethod.BICUBIC);
}
function pf_save(doc, file, fmt, quality) {
  if (fmt === 'jpg') {
    if (doc.mode !== DocumentMode.RGB) doc.changeMode(ChangeMode.RGB);
    var jo = new JPEGSaveOptions(); jo.quality = quality; jo.embedColorProfile = true;
    doc.saveAs(file, jo, true, Extension.LOWERCASE);
  } else if (fmt === 'png') {
    var po = new PNGSaveOptions(); po.compression = 6;
    doc.saveAs(file, po, true, Extension.LOWERCASE);
  } else if (fmt === 'tif') {
    var to = new TiffSaveOptions(); to.imageCompression = TIFFEncoding.TIFFLZW; to.layers = true;
    doc.saveAs(file, to, true, Extension.LOWERCASE);
  } else {
    var ps = new PhotoshopSaveOptions(); ps.layers = true; ps.embedColorProfile = true;
    doc.saveAs(file, ps, true, Extension.LOWERCASE);
  }
}
function pf_decodeBase64(b64) {
  var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var out = [], buffer = 0, bits = 0;
  for (var i = 0; i < b64.length; i++) {
    var c = chars.indexOf(b64.charAt(i));
    if (c < 0) continue;
    buffer = (buffer << 6) | c; bits += 6;
    if (bits >= 8) { bits -= 8; out.push(String.fromCharCode((buffer >> bits) & 255)); }
  }
  return out.join('');
}
function pf_placeBase64Png(target, b64, name, left, top) {
  var f = new File(Folder.temp + '/pf_' + new Date().getTime() + '_' + Math.floor(Math.random() * 1e6) + '.png');
  f.encoding = 'BINARY'; f.open('w'); f.write(pf_decodeBase64(b64)); f.close();
  var src = app.open(f);
  src.activeLayer.duplicate(target, ElementPlacement.PLACEATBEGINNING);
  src.close(SaveOptions.DONOTSAVECHANGES);
  f.remove();
  app.activeDocument = target;
  var lyr = target.activeLayer;
  lyr.name = name;
  var b = lyr.bounds;
  lyr.translate(UnitValue(left - b[0].as('px'), 'px'), UnitValue(top - b[1].as('px'), 'px'));
  return lyr;
}
`;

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
if (input && output) {
  if (!output.exists) output.create();
  var files = input.getFiles(/\\.(jpe?g|png|tiff?|psd|webp|bmp|gif)$/i);
  var done = 0;
  for (var i = 0; i < files.length; i++) {
    if (!(files[i] instanceof File)) continue;
    var doc = app.open(files[i]);
    try {
      ${o.flatten ? 'doc.flatten();' : ''}
      pf_fitSize(doc, ${o.maxSize || 0});
      ${o.includeAdjustments && f ? adjustmentsToJsx(f).replace(/\n/g, '\n      ') : ''}
      var base = doc.name.replace(/\\.[^\\.]+$/, '');
      pf_save(doc, new File(output + '/' + base + '.${o.format}'), '${o.format}', ${o.quality});
      done++;
    } catch (e) {
      $.writeln('Errore su ' + files[i].name + ': ' + e);
    }
    doc.close(SaveOptions.DONOTSAVECHANGES);
  }
  alert('PhotoForge batch completato: ' + done + ' file elaborati.');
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

function layerToJsx(l: Layer, ox: number, oy: number, container: string): string {
  if (l.type === 'text' && l.text) {
    const [r, g, b] = hexToRgb(l.text.color);
    return `(function(){
  var t = ${container}.artLayers.add(); t.kind = LayerKind.TEXT; t.name = ${jsStr(l.name)};
  var ti = t.textItem; ti.contents = ${jsStr(l.text.text.replace(/\n/g, '\r'))};
  ti.size = UnitValue(${l.text.fontSize * 0.72}, 'pt');
  var c = new SolidColor(); c.rgb.red = ${r}; c.rgb.green = ${g}; c.rgb.blue = ${b}; ti.color = c;
  ti.justification = Justification.${l.text.align === 'center' ? 'CENTER' : l.text.align === 'right' ? 'RIGHT' : 'LEFT'};
  ti.position = [UnitValue(${Math.round(l.x - ox)}, 'px'), UnitValue(${Math.round(l.y - oy + l.text.fontSize)}, 'px')];
  t.opacity = ${Math.round(l.opacity * 100)}; t.blendMode = BlendMode.${PS_BLEND[l.blendMode]}; t.visible = ${l.visible};
  ${l.rotation ? `t.rotate(${((l.rotation * 180) / Math.PI).toFixed(2)}, AnchorPosition.MIDDLECENTER);` : ''}
})();`;
  }
  const baked = bakeRotation({ ...l, canvas: isDefaultFilters(l.filters) ? l.canvas : applyFilters(l.canvas, l.filters) });
  const b64 = baked.canvas.toDataURL('image/png').split(',')[1];
  return `(function(){
  var lyr = pf_placeBase64Png(doc, ${jsStr(b64)}, ${jsStr(l.name)}, ${Math.round(baked.x - ox)}, ${Math.round(baked.y - oy)});
  ${container !== 'doc' ? `lyr.move(${container}, ElementPlacement.PLACEATBEGINNING);` : ''}
  lyr.opacity = ${Math.round(l.opacity * 100)}; lyr.blendMode = BlendMode.${PS_BLEND[l.blendMode]}; lyr.visible = ${l.visible};
})();`;
}

function rebuildScript(doc: EditorDocument): string {
  const ab = doc.artboards[0];
  const parts: string[] = [];
  const sets = new Map<string, string>();
  doc.groups.forEach((g, i) => sets.set(g.id, `set${i}`));
  for (const g of doc.groups) {
    const v = sets.get(g.id) as string;
    parts.push(
      `var ${v} = doc.layerSets.add(); ${v}.name = ${jsStr(g.name)}; ${v}.opacity = ${Math.round(g.opacity * 100)}; ${v}.visible = ${g.visible};`,
    );
  }
  for (const l of doc.layers) {
    if (l.artboardId && l.artboardId !== ab.id) continue;
    parts.push(layerToJsx(l, ab.x, ab.y, l.groupId ? (sets.get(l.groupId) ?? 'doc') : 'doc'));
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
