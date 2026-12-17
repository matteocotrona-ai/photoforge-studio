import type { ToolPointer } from '../../src/tools/toolUtils';

export function ptr(x: number, y: number, extra: Partial<ToolPointer> = {}): ToolPointer {
  return { x, y, sx: x, sy: y, shift: false, alt: false, ctrl: false, button: 0, pressure: 0.5, ...extra };
}
