import { OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MathUtils, Vector3 } from 'three'
import Crates from './Crates'
import Ground from './Ground'
import { METRICS, placeShops, stackHeight } from './layout'
import Shop from './Shop'

const INTRO_SECONDS = 2.6
const PANEL_SHIFT = 135 // half the details panel, in pixels
const HOME_TARGET = new Vector3(0, 0, 1.2)

// Opening fly-in, slow orbit, and a gentle lean towards the chosen shop.
function CameraRig({ focus, still }) {
  const controls = useRef(null)
  const startedAt = useRef(null)
  const shift = useRef(0)
  const [touched, setTouched] = useState(false)
  const camera = useThree((state) => state.camera)
  const element = useThree((state) => state.gl.domElement)
  const width = useThree((state) => state.size.width)
  const height = useThree((state) => state.size.height)
  const goal = useMemo(() => new Vector3(), [])

  // Narrow screens see less sideways, so stand further back.
  const distance = 35 * Math.max(1, (1.2 * height) / width)

  useEffect(() => {
    camera.position.setFromSphericalCoords(distance, MathUtils.degToRad(56), MathUtils.degToRad(18))
    camera.lookAt(HOME_TARGET)
    startedAt.current = still ? 'done' : null
    // Let a vertical swipe scroll the page; sideways still turns the scene.
    element.style.touchAction = 'pan-y'
  }, [camera, element, distance, still])

  useFrame(({ clock }, delta) => {
    if (!controls.current) return
    if (startedAt.current !== 'done') {
      if (startedAt.current === null) startedAt.current = clock.elapsedTime
      const t = Math.min((clock.elapsedTime - startedAt.current) / INTRO_SECONDS, 1)
      const ease = 1 - (1 - t) ** 3
      camera.position.setFromSphericalCoords(
        MathUtils.lerp(distance * 1.7, distance, ease),
        MathUtils.degToRad(MathUtils.lerp(14, 56, ease)),
        MathUtils.degToRad(MathUtils.lerp(-50, 18, ease)),
      )
      if (t === 1) startedAt.current = 'done'
    }
    goal.copy(HOME_TARGET)
    if (focus) goal.set(focus.x * 0.3, 0, focus.z * 0.3 + 1.2)
    if (still) controls.current.target.copy(goal)
    else controls.current.target.lerp(goal, 1 - Math.exp(-3 * delta))
    controls.current.update()

    // On wide screens the details panel covers the right side, so slide the view out from under it.
    const wanted = focus && width > 640 ? PANEL_SHIFT : 0
    shift.current = still ? wanted : MathUtils.damp(shift.current, wanted, 4, delta)
    camera.setViewOffset(width, height, shift.current, 0, width, height)
  })

  return (
    <OrbitControls
      ref={controls}
      enableZoom={false}
      enablePan={false}
      minPolarAngle={0.35}
      maxPolarAngle={1.35}
      autoRotate={!still && !touched && !focus}
      autoRotateSpeed={0.45}
      onStart={() => {
        startedAt.current = 'done'
        setTouched(true)
      }}
    />
  )
}

// Redraw after every React change when nothing is animating.
function DrawOnChange({ on }) {
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    invalidate()
  }, [invalidate, on])
  return null
}

// The neighbourhood: shops around the campus, each with a stack of crates for the chosen metric.
export default function Scene({ stores, metric, selectedId, onSelect, still }) {
  const box = useRef(null)
  const [onScreen, setOnScreen] = useState(true)
  const [hoveredId, setHoveredId] = useState(null)
  const points = useMemo(() => placeShops(stores), [stores])
  const { perCrate } = METRICS[metric]
  const leader = useMemo(() => Math.max(...stores.map((store) => store[metric])), [stores, metric])
  const focus = points.find((point) => point.id === selectedId)

  // Don't spend battery on a scene nobody can see.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting))
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={box} className="scene" style={{ cursor: hoveredId ? 'pointer' : 'grab' }} aria-hidden="true">
      <Canvas
        shadows="percentage"
        dpr={[1, 1.75]}
        camera={{ fov: 38, near: 0.5, far: 160 }}
        frameloop={still ? 'demand' : onScreen ? 'always' : 'never'}
        onPointerMissed={() => onSelect(null)}
      >
        <color attach="background" args={['#0d2018']} />
        <hemisphereLight args={['#bcd9ff', '#2f6a4e', 1.7]} />
        <directionalLight
          position={[12, 20, 14]}
          intensity={2.4}
          color="#fff0d2"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-20}
          shadow-camera-right={20}
          shadow-camera-top={20}
          shadow-camera-bottom={-20}
          shadow-bias={-0.0005}
        />
        <CameraRig focus={focus} still={still} />
        <Ground target={focus} still={still} />
        {stores.map((store, order) => (
          <Shop
            key={store.store_id}
            store={store}
            point={points[order]}
            order={order}
            labelHeight={stackHeight(store[metric], perCrate)}
            selected={store.store_id === selectedId}
            hovered={store.store_id === hoveredId}
            showLabel={!selectedId && store[metric] === leader && leader > 0}
            still={still}
            onSelect={onSelect}
            onHover={setHoveredId}
          />
        ))}
        <Crates
          stores={stores}
          points={points}
          metric={metric}
          perCrate={perCrate}
          still={still}
          startDelay={0.5}
          onSelect={onSelect}
          onHover={setHoveredId}
        />
        <DrawOnChange on={`${metric}-${selectedId}-${hoveredId}`} />
      </Canvas>
    </div>
  )
}
