import Photopea from 'photopea'

let engine: Promise<Photopea> | null = null

const getEngine = (): Promise<Photopea> => {
  if (!engine) {
    const host = document.createElement('div')
    host.setAttribute('aria-hidden', 'true')
    host.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;'
    document.body.appendChild(host)
    engine = Photopea.createEmbed(host, {
      environment: {
        vmode: 2,
        showtools: [],
        panels: [],
        menus: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      },
    })
  }
  return engine
}

export const exportPng = async (psdDataUrl: string): Promise<ArrayBuffer> => {
  const pea = await getEngine()
  const response = await fetch(psdDataUrl)
  const bytes = await response.arrayBuffer()
  await pea.loadAsset(bytes)
  const blob = await pea.exportImage('png')
  return blob.arrayBuffer()
}
