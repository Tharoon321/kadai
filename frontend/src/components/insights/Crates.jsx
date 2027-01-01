import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { CanvasTexture, Object3D, SRGBColorSpace } from 'three'
import { CRATE, crateFills, SHOP_HEIGHT } from './layout'

const DROP_SECONDS = 0.55
const DROP_FROM = 7

// One crate side: a pale panel in a dark frame, so stacked crates can be counted.
function slatTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const draw = canvas.getContext('2d')
  draw.fillStyle = '#8a5614'
  draw.fillRect(0, 0, 64, 64)
  draw.fillStyle = '#f7bd55'
  draw.fillRect(4, 9, 56, 46)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

// Falls, lands, and settles with one small bounce.
function dropHeight(t) {
  if (t >= 1) return 0
  if (t < 0.7) return 1 - (t / 0.7) ** 2
  const bounce = (t - 0.7) / 0.3
  return 0.05 * Math.sin(Math.PI * bounce)
}

// Every crate in the scene is one instanced mesh, so the whole market is a single draw call.
export default function Crates({ stores, points, metric, perCrate, still, startDelay, onSelect, onHover }) {
  const mesh = useRef(null)
  const startedAt = useRef(null)
  const texture = useMemo(slatTexture, [])
  useEffect(() => () => texture.dispose(), [texture])

  const crates = useMemo(
    () =>
      stores.flatMap((store, order) => {
        let y = SHOP_HEIGHT
        return crateFills(store[metric], perCrate).map((fill, level) => {
          const height = fill * CRATE.height
          const crate = {
            storeId: store.store_id, x: points[order].x, z: points[order].z, y: y + height / 2, fill,
            turn: ((level * 37) % 11 - 5) * 0.012, // a hand-stacked look, the same every time
            delay: startDelay + order * 0.07 + level * 0.045,
          }
          y += height
          return crate
        })
      }),
    [stores, points, metric, perCrate, startDelay],
  )

  const helper = useMemo(() => new Object3D(), [])

  useEffect(() => {
    startedAt.current = null
  }, [crates])

  useFrame(({ clock }) => {
    if (!mesh.current || startedAt.current === 'done') return
    if (startedAt.current === null) startedAt.current = clock.elapsedTime
    const elapsed = clock.elapsedTime - startedAt.current
    let moving = false
    crates.forEach((crate, index) => {
      const t = still ? 1 : (elapsed - crate.delay) / DROP_SECONDS
      if (t < 1) moving = true
      helper.position.set(crate.x, crate.y + dropHeight(Math.max(t, 0)) * DROP_FROM, crate.z)
      helper.rotation.set(0, crate.turn, 0)
      const size = t <= 0 ? 0.0001 : 1
      helper.scale.set(size, size * crate.fill, size)
      helper.updateMatrix()
      mesh.current.setMatrixAt(index, helper.matrix)
    })
    mesh.current.instanceMatrix.needsUpdate = true
    if (!moving) {
      mesh.current.computeBoundingSphere() // needed to hit-test clicks, so only once they stand still
      startedAt.current = 'done'
    }
  })

  if (!crates.length) return null
  return (
    <instancedMesh
      key={crates.length}
      ref={mesh}
      args={[undefined, undefined, crates.length]}
      castShadow
      receiveShadow
      onClick={(event) => {
        event.stopPropagation()
        onSelect(crates[event.instanceId]?.storeId)
      }}
      onPointerMove={(event) => {
        event.stopPropagation()
        onHover(crates[event.instanceId]?.storeId)
      }}
      onPointerOut={() => onHover(null)}
    >
      <boxGeometry args={[CRATE.width, CRATE.height * 0.9, CRATE.width]} />
      <meshStandardMaterial map={texture} roughness={0.75} emissive="#8a5614" emissiveIntensity={0.3} />
    </instancedMesh>
  )
}
