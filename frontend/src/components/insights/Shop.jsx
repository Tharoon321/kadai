import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { km } from '../../format'
import Label from './Label'
import { SHOP_HEIGHT } from './layout'

const STRIPES = 6
const WIDTH = 1.9
const DEPTH = 1.5

const easeOut = (t) => 1 - (1 - t) ** 3

// One kadai: walls, a lit counter and a striped awning. Green awning = open, grey = closed.
export default function Shop({ store, point, order, labelHeight, selected, hovered, showLabel, still, onSelect, onHover }) {
  const body = useRef(null)
  const ring = useRef(null)
  const startedAt = useRef(null)
  const stripes = useMemo(() => Array.from({ length: STRIPES }, (_, i) => i), [])
  const awning = store.is_open ? '#22a355' : '#7d8782'
  const active = selected || hovered
  // On phones the details panel names the chosen shop, and a long label would run off the edge.
  const narrow = useThree((state) => state.size.width <= 640)
  const labelled = active ? !(narrow && selected) : showLabel

  useFrame(({ clock }) => {
    if (startedAt.current === null) startedAt.current = clock.elapsedTime
    const t = still ? 1 : Math.min(Math.max((clock.elapsedTime - startedAt.current - 0.2 - order * 0.07) / 0.6, 0), 1)
    body.current.scale.y = Math.max(easeOut(t), 0.001)
    if (ring.current && !still) ring.current.scale.setScalar(1 + 0.05 * Math.sin(clock.elapsedTime * 3.2))
  })

  return (
    <group position={[point.x, 0, point.z]}>
      <group
        ref={body}
        onClick={(event) => {
          event.stopPropagation()
          onSelect(store.store_id)
        }}
        onPointerOver={(event) => {
          event.stopPropagation()
          onHover(store.store_id)
        }}
        onPointerOut={() => onHover(null)}
      >
        <mesh position={[0, SHOP_HEIGHT / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[WIDTH, SHOP_HEIGHT, DEPTH]} />
          <meshStandardMaterial color={active ? '#fbf3df' : '#d9cfb8'} roughness={0.9} />
        </mesh>
        {/* lit counter */}
        <mesh position={[0, 0.62, DEPTH / 2 + 0.01]}>
          <planeGeometry args={[WIDTH * 0.78, 0.72]} />
          <meshBasicMaterial color={store.is_open ? '#ffcf70' : '#39423d'} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0.2, DEPTH / 2 + 0.1]} castShadow>
          <boxGeometry args={[WIDTH * 0.86, 0.4, 0.22]} />
          <meshStandardMaterial color="#8a5a22" roughness={0.8} />
        </mesh>
        {/* awning */}
        <group position={[0, 1.24, DEPTH / 2 + 0.26]} rotation={[0.5, 0, 0]}>
          {stripes.map((i) => (
            <mesh key={i} position={[(i - (STRIPES - 1) / 2) * (2.1 / STRIPES), 0, 0]} castShadow>
              <boxGeometry args={[2.1 / STRIPES, 0.06, 0.72]} />
              <meshStandardMaterial color={i % 2 ? '#f6f1e4' : awning} roughness={0.7} />
            </mesh>
          ))}
        </group>
      </group>

      {selected && (
        <mesh ref={ring} position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.62, 1.78, 48]} />
          <meshBasicMaterial color="#ffcf70" toneMapped={false} />
        </mesh>
      )}

      {labelled && (
        <Label
          kind={active ? 'active' : 'shop'}
          text={store.name}
          extra={active ? km(store.distance_km) : undefined}
          position={[0, labelHeight + 0.7, 0]}
        />
      )}
    </group>
  )
}
