/** ImageData compatibile per i test in Node (le funzioni del motore leggono solo data/width/height). */
export function makeImage(w: number, h: number, fill: [number, number, number, number]): ImageData {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) data.set(fill, i);
  return { data, width: w, height: h, colorSpace: 'srgb' } as ImageData;
}

export function setPixel(img: ImageData, x: number, y: number, rgba: [number, number, number, number]): void {
  img.data.set(rgba, (y * img.width + x) * 4);
}
