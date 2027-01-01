import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { CanvasTexture, LinearFilter, MathUtils, SRGBColorSpace } from 'three'

const SHARPNESS = 3 // texture pixels per screen pixel
const STYLES = {
  shop: { size: 13, fill: '#07130dd9', ink: '#f3f8f5' },
  active: { size: 14, fill: '#07130df2', ink: '#f3f8f5' },
  campus: { size: 13, fill: '#e8eef9', ink: '#14251c' },
  ring: { size: 12, fill: null, ink: '#c3e2d1' },
}

// Draws the text once and returns it with its size in screen pixels.
function drawLabel(text, extra, { size, fill, ink }) {
  const canvas = document.createElement('canvas')
  const draw = canvas.getContext('2d')
  const font = `600 ${size * SHARPNESS}px system-ui, 'Noto Sans Tamil', sans-serif`
  const pad = 9 * SHARPNESS
  const gap = extra ? 8 * SHARPNESS : 0
  draw.font = font
  const textWidth = draw.measureText(text).width
  canvas.width = Math.ceil(textWidth + gap + (extra ? draw.measureText(extra).width : 0) + pad * 2)
  canvas.height = Math.ceil(size * 1.9 * SHARPNESS)
  if (fill) {
    draw.fillStyle = fill
    draw.roundRect(0, 0, canvas.width, canvas.height, 8 * SHARPNESS)
    draw.fill()
  }
  draw.font = font // resizing the canvas resets it
  draw.textBaseline = 'middle'
  draw.fillStyle = ink
  draw.fillText(text, pad, canvas.height / 2)
  if (extra) {
    draw.fillStyle = '#ffd98a'
    draw.fillText(extra, pad + textWidth + gap, canvas.height / 2)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.minFilter = LinearFilter
  texture.generateMipmaps = false
  return { texture, width: canvas.width / SHARPNESS, height: canvas.height / SHARPNESS }
}

// A text label that faces the camera and keeps the same size on screen at any distance.
export default function Label({ text, extra, kind = 'shop', position }) {
  const viewHeight = useThree((state) => state.size.height)
  const fov = useThree((state) => state.camera.fov)
  const { texture, width, height } = useMemo(() => drawLabel(text, extra, STYLES[kind]), [text, extra, kind])
  useEffect(() => () => texture.dispose(), [texture])

  const perPixel = (2 * Math.tan(MathUtils.degToRad(fov / 2))) / viewHeight
  return (
    <sprite position={position} scale={[width * perPixel, height * perPixel, 1]} renderOrder={kind === 'active' ? 11 : 10} raycast={() => null}>
      <spriteMaterial map={texture} sizeAttenuation={false} depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  )
}
