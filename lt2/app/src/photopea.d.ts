declare module 'photopea' {
  export default class Photopea {
    static createEmbed(parent: HTMLElement, config?: Record<string, unknown>): Promise<Photopea>
    loadAsset(asset: ArrayBuffer): Promise<string[]>
    exportImage(type?: string): Promise<Blob>
    runScript(script: string): Promise<unknown[]>
  }
}
