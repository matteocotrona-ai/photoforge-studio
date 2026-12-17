// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createCanvas, ctx2d } from '../../src/engine/canvasUtils';
import { createTextLayer, textDataFromSettings } from '../../src/state/docFactory';
import { getState } from '../../src/state/useEditorStore';
import { generatePsScript, generatePreset } from '../../src/io/photoshopBridge';
import type { PsBridgeOptions, PsScriptKind } from '../../src/types/workspace';
import { DEFAULT_FILTERS } from '../../src/types/document';
import { addRectLayer, setupDoc } from '../helpers/editor';

const opts = (kind: PsScriptKind, extra: Partial<PsBridgeOptions> = {}): PsBridgeOptions => ({
  kind,
  inputFolder: '',
  outputFolder: '',
  format: 'jpg',
  quality: 10,
  maxSize: 0,
  flatten: false,
  includeAdjustments: true,
  ...extra,
});

/** Compila lo script come JavaScript (senza la direttiva #target) e verifica l'assenza di sintassi non ES3. */
function assertEs3(script: string) {
  const body = script.replace(/^#target.*$/m, '');
  expect(() => new Function(body)).not.toThrow();
  expect(body).not.toMatch(/=>|\blet\s|\bconst\s|`/);
}

describe('script per Photoshop', () => {
  it.each(['batch-convert', 'export-layers', 'rebuild-document', 'apply-adjustments'] as PsScriptKind[])('%s è ES3 valido', (kind) => {
    setupDoc(20, 20);
    assertEs3(generatePsScript(opts(kind), getState().doc, { ...DEFAULT_FILTERS, brightness: 10 }));
  });

  it('un nome documento con a capo non può iniettare codice', () => {
    setupDoc(20, 20);
    const doc = { ...getState().doc, name: "x\napp.system('calc')" };
    const script = generatePsScript(opts('rebuild-document'), doc, null);
    expect(script.split('\n').some((line) => line.startsWith('app.system'))).toBe(false);
    assertEs3(script);
  });

  it('il testo ricostruito mantiene la dimensione in px (72 ppi)', () => {
    setupDoc(200, 200);
    const t = createTextLayer({ ...textDataFromSettings(getState().settings, '#000', 'Ciao'), fontSize: 64 }, 10, 10, getState().doc.artboards[0]);
    getState().patchDoc({ layers: [...getState().doc.layers, t] });
    expect(generatePsScript(opts('rebuild-document'), getState().doc, null)).toContain("ti.size = UnitValue(64, 'pt')");
  });

  it('i gruppi restano sopra i livelli sottostanti esterni al gruppo', () => {
    setupDoc(20, 20);
    getState().patchDoc({ groups: [{ id: 'g', name: 'G', visible: true, opacity: 1, blendMode: 'normal', collapsed: false, artboardId: null }] });
    addRectLayer('Logo', '#f00', { x: 0, y: 0, w: 5, h: 5 }, { groupId: 'g' });
    const script = generatePsScript(opts('rebuild-document'), getState().doc, null);
    expect(script.indexOf('"Livello 1"')).toBeGreaterThan(0);
    expect(script.indexOf('layerSets.add()')).toBeGreaterThan(script.indexOf('"Livello 1"'));
  });

  it('le maschere di ritaglio diventano livelli raggruppati e le maschere vengono applicate', () => {
    setupDoc(20, 20, '#ffffff');
    const hidden = createCanvas(20, 20);
    addRectLayer('Foto', '#f00', { x: 0, y: 0, w: 20, h: 20 }, { clipped: true, mask: hidden, maskEnabled: true });
    const script = generatePsScript(opts('rebuild-document'), getState().doc, null);
    expect(script).toContain('lyr.grouped = true');
    const red = createCanvas(20, 20);
    const c = ctx2d(red);
    c.fillStyle = '#f00';
    c.fillRect(0, 0, 20, 20);
    expect(script).not.toContain(red.toDataURL('image/png').split(',')[1]);
  });

  it('i livelli nascosti vengono resi visibili prima dell\'esportazione', () => {
    setupDoc(20, 20);
    expect(generatePsScript(opts('export-layers'), getState().doc, null)).toContain('tmp.activeLayer.visible = true');
  });

  it('il batch non sovrascrive gli originali né i file con lo stesso nome', () => {
    setupDoc(20, 20);
    const script = generatePsScript(opts('batch-convert'), getState().doc, null);
    expect(script).toContain('input.fsName === output.fsName');
    expect(script).toContain('pf_uniqueFile(');
    expect(script).toContain('BitsPerChannelType.EIGHT');
    expect(script).toMatch(/alert\([^)]*failed/);
  });

  it('il preset converte la qualità da 1–12 a 0–100', () => {
    expect(JSON.parse(generatePreset(opts('batch-convert', { quality: 12 }), null)).quality).toBe(100);
  });
});
