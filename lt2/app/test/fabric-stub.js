// Stub `fabric` untuk test Node (esbuild --alias:fabric=./test/fabric-stub.js).
// Permukaan minimal yang dipakai FabricDesignEditor + ProtoFrameEditor:
// Canvas + Rect + Textbox + Text + Image + event object:moving/scaling/modified.
// Bukan Fabric sungguhan — TIDAK untuk verifikasi perilaku gestur di browser;
// gestur nyata hanya teruji di HP.
//
// toCanvasElement mensimulasikan rasterisasi secukupnya untuk writer PSD:
// getImageData mengembalikan alpha=255 di dalam gabungan rect objek yang
// sedang visible (dipotong clipPath bila ada), 0 di luar — supaya trimLayer
// bisa membuktikan foto UTUH (clipPath dilepas saat render layer) vs
// terpotong kotak frame.
class BaseStub {
  constructor(opts = {}) {
    Object.assign(this, {
      left: 0, top: 0, width: 0, height: 0, scaleX: 1, scaleY: 1, angle: 0,
      originX: 'left', originY: 'top', visible: true, opacity: 1,
      selectable: true, hasControls: true, hasBorders: true, lockRotation: false,
      lockUniScaling: false, lockSkewingX: false, lockSkewingY: false,
      cornerSize: 40, touchCornerSize: 88, transparentCorners: false,
      cornerColor: '', cornerStrokeColor: '', borderColor: '',
      borderOpacityWhenMoving: 1, cornerStyle: 'circle', padding: 0,
      minScaleLimit: 0.1, centeredScaling: false, fill: '', stroke: null, strokeWidth: 0,
      clipPath: null, shadow: null, flipX: false, flipY: false, filters: [],
    }, opts)
    this.__handlers = {}
  }
  set(key, value) {
    if (typeof key === 'object' && key !== null) Object.assign(this, key)
    else this[key] = value
    return this
  }
  get(key) { return this[key] }
  setCoords() { return this }
  getScaledWidth() { return this.width * (this.scaleX || 1) }
  getScaledHeight() { return this.height * (this.scaleY || 1) }
  getCenterPoint() {
    const w = (this.width || 0) * (this.scaleX || 1)
    const h = (this.height || 0) * (this.scaleY || 1)
    // `left`/`top` adalah posisi origin objek: 'left' → tepi kiri,
    // 'center' → tengah, 'right' → tepi kanan (idem Y).
    const cx = this.originX === 'center' ? (this.left || 0) : this.originX === 'right' ? (this.left || 0) - w / 2 : (this.left || 0) + w / 2
    const cy = this.originY === 'center' ? (this.top || 0) : this.originY === 'bottom' ? (this.top || 0) - h / 2 : (this.top || 0) + h / 2
    return { x: cx, y: cy }
  }
  setPositionByOrigin(point, originX, originY) {
    const w = (this.width || 0) * (this.scaleX || 1)
    const h = (this.height || 0) * (this.scaleY || 1)
    const oxOff = originX === 'center' ? w / 2 : originX === 'right' ? w : 0
    const oyOff = originY === 'center' ? h / 2 : originY === 'bottom' ? h : 0
    const myOxOff = this.originX === 'center' ? w / 2 : this.originX === 'right' ? w : 0
    const myOyOff = this.originY === 'center' ? h / 2 : this.originY === 'bottom' ? h : 0
    this.left = point.x - oxOff + myOxOff
    this.top = point.y - oyOff + myOyOff
    return this
  }
  getBoundingRect() {
    const w = (this.width || 0) * (this.scaleX || 1)
    const h = (this.height || 0) * (this.scaleY || 1)
    const c = this.getCenterPoint()
    return { left: c.x - w / 2, top: c.y - h / 2, width: w, height: h }
  }
  clone(cb) {
    const copy = Object.create(Object.getPrototypeOf(this))
    Object.assign(copy, this)
    copy.__handlers = {}
    if (typeof cb === 'function') cb(copy)
    return copy
  }
  on(event, handler) { (this.__handlers[event] ||= []).push(handler); return this }
  off() { return this }
  setControlsVisibility() { return this }
  toDataURL() { return 'data:image/png;base64,AAAA' }
}

class RectStub extends BaseStub {
  constructor(opts = {}) { super(opts); this.type = 'rect' }
}

class TextStub extends BaseStub {
  constructor(text = '', opts = {}) {
    super(opts)
    this.type = 'text'
    this.text = text
    this.fontFamily = opts.fontFamily || ''
    this.fontSize = opts.fontSize || 16
    this.fontWeight = opts.fontWeight || 400
    this.fontStyle = opts.fontStyle || 'normal'
    this.charSpacing = opts.charSpacing || 0
    this.textAlign = opts.textAlign || 'left'
    this.lineHeight = opts.lineHeight || 1.16
    this.textLines = String(text).split('\n')
    if (!this.width) this.width = Math.max(10, String(text).length * (this.fontSize || 16) * 0.6)
    if (!this.height) this.height = (this.fontSize || 16) * 1.16 * this.textLines.length
  }
  initDimensions() {
    this.textLines = String(this.text || '').split('\n')
    this.height = (this.fontSize || 16) * 1.16 * this.textLines.length
    return this
  }
}

class TextboxStub extends TextStub {
  constructor(text = '', opts = {}) {
    super(text, opts)
    this.type = 'textbox'
    this.width = opts.width || 440
    this.padding = opts.padding || 0
    this.initDimensions()
  }
}

class ImageStub extends BaseStub {
  constructor(el, opts = {}) {
    super(opts)
    this.type = 'image'
    this.__element = el || null
    this.width = (el && el.width) || opts.width || 0
    this.height = (el && el.height) || opts.height || 0
    if (opts.width != null) this.width = opts.width
    if (opts.height != null) this.height = opts.height
  }
  applyFilters() { return this }
  toDataURL() { return 'data:image/png;base64,AAAA' }
}

// fromURL: data URL SVG diurai width/height-nya (foto contoh test 600x750);
// format lain → 600x750 (ukuran foto uji standar).
ImageStub.fromURL = function (url, callback) {
  let w = 600, h = 750
  try {
    const text = decodeURIComponent(String(url).split(',').slice(1).join(','))
    const m = text.match(/width="(\d+)"[^>]*height="(\d+)"/) || text.match(/height="(\d+)"[^>]*width="(\d+)"/)
    if (m) { w = Number(m[1]); h = Number(m[2]) }
  } catch { /* pakai default */ }
  const img = new ImageStub({ width: w, height: h })
  if (typeof callback === 'function') callback(img)
  return img
}

class ShadowStub {
  constructor(opts = {}) { Object.assign(this, opts) }
}

class PointStub {
  constructor(x = 0, y = 0) { this.x = x; this.y = y }
}

class CircleStub extends BaseStub {
  constructor(opts = {}) {
    super(opts)
    this.radius = opts.radius || 0
    this.width = this.radius * 2
    this.height = this.radius * 2
  }
}
class TriangleStub extends BaseStub {}
class PolygonStub extends BaseStub {
  constructor(points = [], opts = {}) {
    super(opts)
    this.points = points
  }
}
class PathStub extends BaseStub {}

// Filter stub: konstruktor menerima opsi, tanpa efek raster.
class FilterStub {
  constructor(opts = {}) { Object.assign(this, opts) }
}
const filters = {
  Grayscale: FilterStub,
  Sepia: FilterStub,
  Brightness: FilterStub,
  Contrast: FilterStub,
  Saturation: FilterStub,
}

let lastCanvas = null

// Rect (x,y,w,h) satu objek dalam koordinat kanvas 2x, dipotong clipPath.
// w/h dihitung dalam unit kanvas dulu, baru dikali mult — jangan kalikan
// pusat dengan mult dua kali (bug: foto tampak terpotong di simulasi).
function objectRects(obj, mult) {
  const w = (obj.width || 0) * (obj.scaleX || 1)
  const h = (obj.height || 0) * (obj.scaleY || 1)
  const c = obj.getCenterPoint()
  let x0 = (c.x - w / 2) * mult
  let y0 = (c.y - h / 2) * mult
  let x1 = x0 + w * mult
  let y1 = y0 + h * mult
  const clip = obj.clipPath
  if (clip) {
    // clipPath absolutePositioned: koordinat kanvas desain.
    const cw = (clip.width || 0) * mult
    const ch = (clip.height || 0) * mult
    const cx0 = (clip.left || 0) * mult
    const cy0 = (clip.top || 0) * mult
    x0 = Math.max(x0, cx0); y0 = Math.max(y0, cy0)
    x1 = Math.min(x1, cx0 + cw); y1 = Math.min(y1, cy0 + ch)
  }
  return { x0: Math.floor(x0), y0: Math.floor(y0), x1: Math.ceil(x1), y1: Math.ceil(y1) }
}

class CanvasStub {
  constructor(el, opts = {}) {
    this.el = el
    this.opts = opts
    this.width = opts.width || 0
    this.height = opts.height || 0
    this.backgroundColor = opts.backgroundColor || null
    this.__objects = []
    this.__handlers = {}
    this.__active = null
    this.__zoom = 1
    lastCanvas = this
  }
  setWidth(w) { this.width = w; return this }
  setHeight(h) { this.height = h; return this }
  setDimensions(dim) {
    if (dim.width != null) this.width = dim.width
    if (dim.height != null) this.height = dim.height
    return this
  }
  getWidth() { return this.width }
  getHeight() { return this.height }
  setZoom(z) { this.__zoom = z; return this }
  getZoom() { return this.__zoom }
  add(obj) { this.__objects.push(obj); return this }
  remove(obj) { this.__objects = this.__objects.filter((o) => o !== obj); return this }
  getObjects() { return this.__objects.slice() }
  clear() { this.__objects = []; return this }
  moveTo(obj, index) {
    this.__objects = this.__objects.filter((o) => o !== obj)
    this.__objects.splice(Math.max(0, Math.min(index, this.__objects.length)), 0, obj)
    return this
  }
  on(event, handler) { (this.__handlers[event] ||= []).push(handler); return this }
  off(event, handler) {
    if (!event) this.__handlers = {}
    else if (!handler) delete this.__handlers[event]
    else this.__handlers[event] = (this.__handlers[event] || []).filter((h) => h !== handler)
    return this
  }
  __fire(event, payload) { for (const h of this.__handlers[event] || []) h(payload) }
  setActiveObject(obj) { this.__active = obj; return this }
  getActiveObject() { return this.__active || null }
  discardActiveObject() { this.__active = null; return this }
  requestRenderAll() { return this }
  renderAll() { return this }
  dispose() { this.__objects = []; this.__handlers = {}; return this }
  getElement() { return this.el }
  toDataURL() { return 'data:image/png;base64,AAAA' }
  // Simulasi raster: kanvas 2D tiruan yang getImageData-nya menghitung
  // alpha dari objek visible saat ini (lihat objectRects).
  toCanvasElement(mult = 1) {
    const canvas = this
    const width = Math.round((this.width || 0) * mult)
    const height = Math.round((this.height || 0) * mult)
    const rects = this.__objects
      .filter((o) => o.visible !== false)
      .map((o) => objectRects(o, mult))
      .filter((r) => r.x1 > r.x0 && r.y1 > r.y0)
    const ctx = {
      canvas: null,
      getImageData(x, y, w, h) {
        const data = new Uint8ClampedArray(w * h * 4)
        for (const r of rects) {
          const rx0 = Math.max(x, r.x0), ry0 = Math.max(y, r.y0)
          const rx1 = Math.min(x + w, r.x1), ry1 = Math.min(y + h, r.y1)
          for (let py = ry0; py < ry1; py++) {
            for (let px = rx0; px < rx1; px++) {
              const idx = ((py - y) * w + (px - x)) * 4
              data[idx + 3] = 255
            }
          }
        }
        return { width: w, height: h, data }
      },
      drawImage() {},
      fillRect() {},
      fill() {},
      beginPath() {},
      moveTo() {},
      arcTo() {},
      arc() {},
      lineTo() {},
      closePath() {},
    }
    const el = {
      width, height,
      getContext: () => ctx,
      toDataURL: () => 'data:image/png;base64,AAAA',
    }
    ctx.canvas = el
    return el
  }
}

export const fabric = {
  Canvas: CanvasStub,
  Rect: RectStub,
  Text: TextStub,
  Textbox: TextboxStub,
  Image: ImageStub,
  Circle: CircleStub,
  Triangle: TriangleStub,
  Polygon: PolygonStub,
  Path: PathStub,
  Shadow: ShadowStub,
  Point: PointStub,
  version: '5.3.0-stub',
}
/** Kanvas terakhir yang dibuat (untuk test: memicu event gestur secara manual). */
export const __lastCanvas = () => lastCanvas
export const __resetLastCanvas = () => { lastCanvas = null }
