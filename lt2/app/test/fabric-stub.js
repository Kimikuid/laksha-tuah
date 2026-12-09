// Stub `fabric` untuk test Node (esbuild --alias:fabric=./test/fabric-stub.js).
// Permukaan minimal yang dipakai FabricDesignEditor: Canvas + Rect + event
// object:moving/scaling/modified. Bukan Fabric sungguhan — TIDAK untuk
// verifikasi perilaku gestur di browser; gestur nyata hanya teruji di HP.
class RectStub {
  constructor(opts = {}) {
    Object.assign(this, {
      left: 0, top: 0, width: 0, height: 0, scaleX: 1, scaleY: 1, angle: 0,
      selectable: true, hasControls: true, hasBorders: true, lockRotation: true,
      lockUniScaling: true, lockSkewingX: true, lockSkewingY: true,
      cornerSize: 40, touchCornerSize: 88, transparentCorners: false,
      cornerColor: '', cornerStrokeColor: '', borderColor: '',
      borderOpacityWhenMoving: 1, cornerStyle: 'circle', padding: 0,
      minScaleLimit: 0.1, centeredScaling: false,
    }, opts)
    this.__handlers = {}
  }
  set(key, value) {
    if (typeof key === 'object' && key !== null) Object.assign(this, key)
    else this[key] = value
    return this
  }
  setCoords() { return this }
  getScaledWidth() { return this.width * (this.scaleX || 1) }
  getScaledHeight() { return this.height * (this.scaleY || 1) }
  on() { return this }
  off() { return this }
}

let lastCanvas = null

class CanvasStub {
  constructor(el, opts = {}) {
    this.el = el
    this.opts = opts
    this.width = opts.width || 0
    this.height = opts.height || 0
    this.__objects = []
    this.__handlers = {}
    this.__active = null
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
  add(obj) { this.__objects.push(obj); return this }
  remove(obj) { this.__objects = this.__objects.filter((o) => o !== obj); return this }
  getObjects() { return this.__objects.slice() }
  clear() { this.__objects = []; return this }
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
}

export const fabric = { Canvas: CanvasStub, Rect: RectStub, version: '5.3.0-stub' }
/** Kanvas terakhir yang dibuat (untuk test: memicu event gestur secara manual). */
export const __lastCanvas = () => lastCanvas
export const __resetLastCanvas = () => { lastCanvas = null }
