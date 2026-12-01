import { readPsd, writePsd, type Layer, type Psd } from 'ag-psd'

export interface PsdLayer {
  name: string
  kind: 'group' | 'text' | 'smart' | 'raster'
  text: string
  bounds: { x: number; y: number; width: number; height: number }
}

export interface PsdValues {
  [layerName: string]: string
}

export interface PsdPhoto {
  layerName: string
  dataUrl: string
}

const boundsOf = (layer: Layer) => ({
  x: layer.left ?? 0,
  y: layer.top ?? 0,
  width: Math.max(0, (layer.right ?? 0) - (layer.left ?? 0)),
  height: Math.max(0, (layer.bottom ?? 0) - (layer.top ?? 0)),
})

const walk = (layers: Layer[] | undefined, out: PsdLayer[]) => {
  for (const layer of layers ?? []) {
    const kind: PsdLayer['kind'] = layer.children
      ? 'group'
      : layer.text
        ? 'text'
        : layer.placedLayer
          ? 'smart'
          : 'raster'
    out.push({
      name: layer.name ?? '',
      kind,
      text: layer.text?.text ?? '',
      bounds: boundsOf(layer),
    })
    if (layer.children) walk(layer.children, out)
  }
}

export const readPsdLayers = (bytes: ArrayBuffer): { width: number; height: number; layers: PsdLayer[] } => {
  const psd = readPsd(bytes, {
    skipLayerImageData: true,
    skipCompositeImageData: true,
    skipThumbnail: true,
  })
  const layers: PsdLayer[] = []
  walk(psd.children, layers)
  return { width: psd.width, height: psd.height, layers }
}

const loadImage = (dataUrl: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image()
  img.onload = () => resolve(img)
  img.onerror = () => reject(new Error('Gagal memuat foto.'))
  img.src = dataUrl
})

const photoCanvas = async (dataUrl: string, box: PsdLayer['bounds']) => {
  const img = await loadImage(dataUrl)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(box.width))
  canvas.height = Math.max(1, Math.round(box.height))
  const ctx = canvas.getContext('2d')!
  const scale = Math.max(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight)
  const w = img.naturalWidth * scale
  const h = img.naturalHeight * scale
  ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2 - Math.min(24, h * 0.05), w, h)
  return canvas
}

const findLayer = (layers: Layer[] | undefined, name: string): Layer | undefined => {
  for (const layer of layers ?? []) {
    if (layer.children) {
      const found = findLayer(layer.children, name)
      if (found) return found
    } else if (layer.name === name) return layer
  }
  return undefined
}

export const generatePsd = async (
  bytes: ArrayBuffer,
  values: PsdValues,
  photos: PsdPhoto[] = [],
): Promise<ArrayBuffer> => {
  const psd: Psd = readPsd(bytes, { skipThumbnail: true })
  const changed: string[] = []

  const apply = (layers: Layer[] | undefined) => {
    for (const layer of layers ?? []) {
      if (layer.children) { apply(layer.children); continue }
      if (layer.text && Object.prototype.hasOwnProperty.call(values, layer.name ?? '')) {
        layer.text.text = String(values[layer.name ?? ''])
        changed.push(layer.name ?? '')
      }
    }
  }
  apply(psd.children)

  const replacements: Layer[] = []
  for (const photo of photos) {
    if (!photo?.dataUrl) continue
    const target = findLayer(psd.children, photo.layerName)
    if (!target) continue
    const box = boundsOf(target)
    target.hidden = true
    const canvas = await photoCanvas(photo.dataUrl, box)
    replacements.push({
      name: `${photo.layerName}-generate`,
      canvas,
      left: box.x,
      top: box.y,
      right: box.x + box.width,
      bottom: box.y + box.height,
    } as Layer)
  }
  if (replacements.length) psd.children = [...(psd.children ?? []), ...replacements]

  return writePsd(psd, { invalidateTextLayers: true })
}
