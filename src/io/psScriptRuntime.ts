/** Parti fisse degli script ExtendScript (ES3) generati per Photoshop: intestazione, piè di pagina, funzioni di supporto. */

export const jsStr = (s: string) => JSON.stringify(s);

/** Testo sicuro in un commento // : nessun a capo (eviterebbe l'iniezione di codice). */
const commentSafe = (s: string) => s.replace(/[\r\n\u2028\u2029]+/g, ' ');

export const HEADER = (title: string) => `#target photoshop
// ${commentSafe(title)}
// Generato da PhotoForge Studio Pro il ${new Date().toLocaleString('it-IT')}
// Esecuzione: Photoshop › File › Script › Sfoglia... e seleziona questo file.
app.bringToFront();
var __prevUnits = app.preferences.rulerUnits;
app.preferences.rulerUnits = Units.PIXELS;
app.displayDialogs = DialogModes.NO;
`;

export const FOOTER = `
app.preferences.rulerUnits = __prevUnits;
`;

export const HELPERS = `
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
  if (fmt === 'jpg' || fmt === 'png') {
    if (doc.mode !== DocumentMode.RGB) doc.changeMode(ChangeMode.RGB);
    if (doc.bitsPerChannel !== BitsPerChannelType.EIGHT) doc.bitsPerChannel = BitsPerChannelType.EIGHT;
  }
  if (fmt === 'jpg') {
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
function pf_uniqueFile(folder, base, ext) {
  var f = new File(folder + '/' + base + '.' + ext);
  var n = 2;
  while (f.exists) { f = new File(folder + '/' + base + '-' + n + '.' + ext); n++; }
  return f;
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
  var sb = src.activeLayer.bounds;
  var sx = sb[0].as('px'), sy = sb[1].as('px');
  src.activeLayer.duplicate(target, ElementPlacement.PLACEATBEGINNING);
  src.close(SaveOptions.DONOTSAVECHANGES);
  f.remove();
  app.activeDocument = target;
  var lyr = target.activeLayer;
  lyr.name = name;
  var b = lyr.bounds;
  // i bounds misurano i pixel opachi: si porta l'area opaca nella sua posizione (origine PNG + margine)
  lyr.translate(UnitValue(left + sx - b[0].as('px'), 'px'), UnitValue(top + sy - b[1].as('px'), 'px'));
  return lyr;
}
`;
