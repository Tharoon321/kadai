import { Line } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import Label from './Label'
import { ringRadius, RING_KM } from './layout'

const SEARCH_KM = 5
const PULSE_SECONDS = 4.5
const LABEL_ANGLE = -0.25 // the south side, where the seeded shops are sparse

function circle(radius) {
  return Array.from({ length: 97 }, (_, i) => {
    const angle = (i / 96) * Math.PI * 2
    return [Math.cos(angle) * radius, 0.02, Math.sin(angle) * radius]
  })
}

// A light that spreads from the campus to 5 km: the radius a customer's search covers.
function SearchPulse() {
  const ring = useRef(null)
  useFrame(({ clock }) => {
    const t = (clock.elapsedTime % PULSE_SECONDS) / PULSE_SECONDS
    const radius = ringRadius(SEARCH_KM) * (1 - (1 - t) ** 2)
    ring.current.scale.set(radius, radius, 1)
    ring.current.material.opacity = 0.5 * (1 - t)
  })
  return (
    <mesh ref={ring} position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.975, 1, 96]} />
      <meshBasicMaterial color="#5fe39a" transparent opacity={0} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

// Flowing dashes from the campus to the chosen shop.
function Route({ to, still }) {
  const line = useRef(null)
  useFrame((_, delta) => {
    if (line.current && !still) line.current.material.dashOffset -= delta * 1.6
  })
  return (
    <Line ref={line} points={[[0, 0.06, 0], [to.x, 0.06, to.z]]} color="#ffcf70" lineWidth={3} dashed dashSize={0.5} gapSize={0.35} />
  )
}

export default function Ground({ target, still }) {
  const rings = useMemo(() => RING_KM.map((value) => ({ value, points: circle(ringRadius(value)) })), [])
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[ringRadius(5) + 1.6, 96]} />
        <meshStandardMaterial color="#16382a" roughness={1} />
      </mesh>
      {rings.map(({ value, points }) => (
        <group key={value}>
          <Line points={points} color="#4f8069" lineWidth={1.2} />
          <Label
            kind="ring"
            text={`${value} km`}
            position={[Math.sin(LABEL_ANGLE) * ringRadius(value), 0.1, Math.cos(LABEL_ANGLE) * ringRadius(value)]}
          />
        </group>
      ))}
      {!still && <SearchPulse />}

      {/* the campus gate, where distances are measured from */}
      <group>
        {[-0.34, 0.34].map((x) => (
          <mesh key={x} position={[x, 0.55, 0]} castShadow>
            <boxGeometry args={[0.2, 1.1, 0.2]} />
            <meshStandardMaterial color="#e8eef9" roughness={0.6} />
          </mesh>
        ))}
        <mesh position={[0, 1.18, 0]} castShadow>
          <boxGeometry args={[1.1, 0.2, 0.3]} />
          <meshStandardMaterial color="#e8eef9" roughness={0.6} />
        </mesh>
        <Label kind="campus" text="VIT Chennai" position={[0, 2, 0]} />
      </group>

      {target && <Route to={target} still={still} />}
    </group>
  )
}
