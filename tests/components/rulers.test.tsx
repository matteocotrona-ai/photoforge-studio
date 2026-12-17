// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Ruler } from '../../src/components/canvas/Rulers';
import { useEditorStore } from '../../src/state/useEditorStore';

afterEach(cleanup);

/** Pixel chiari (testo #9e9e9e): le tacche sono #6a6a6a e lo sfondo #2b2b2b. */
function textPixels(c: HTMLCanvasElement, fromX: number): number {
  const d = c.getContext('2d')!.getImageData(fromX, 0, c.width - fromX, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] > 128 && d[i + 1] > 128) n++;
  return n;
}

describe('righelli', () => {
  it('il righello verticale mostra i numeri lungo tutta la sua lunghezza', () => {
    useEditorStore.setState({ view: { zoom: 1, panX: 0, panY: 0 }, viewport: { w: 600, h: 600 }, cursor: null, selection: null });
    const { container } = render(<Ruler orientation="v" />);
    const c = container.querySelector('canvas') as HTMLCanvasElement;
    expect(textPixels(c, 90)).toBeGreaterThan(20);
  });

  it('il righello verticale ha le tacche sul lato del documento, come in Photoshop', () => {
    useEditorStore.setState({ view: { zoom: 1, panX: 0, panY: 0 }, viewport: { w: 600, h: 600 }, cursor: null, selection: null });
    const { container } = render(<Ruler orientation="v" />);
    const c = container.querySelector('canvas') as HTMLCanvasElement;
    // trasposizione: la coordinata y del canvas (base delle tacche = RULER) diventa la x sullo schermo
    expect(c.style.transform.replace(/\s/g, '')).toBe('matrix(0,1,1,0,0,0)');
  });
});
