// Turns store rows from GET /insights into positions and crate counts for the 3D scene.
// Display geometry only: every number shown to the user comes from the database.

// What the crates can stand for. `perCrate` is printed in the legend.
export const METRICS = {
  best_prices: { label: 'Best prices', unit: 'items cheapest here', perCrate: 1, legend: '1 crate = 1 item that is cheapest here' },
  products: { label: 'Products', unit: 'products listed', perCrate: 2, legend: '1 crate = 2 products' },
  stock_units: { label: 'Stock', unit: 'units in stock', perCrate: 100, legend: '1 crate = 100 units in stock' },
}

export const RING_KM = [1, 2, 3, 5]
export const CRATE = { width: 1.05, height: 0.46 }
export const SHOP_HEIGHT = 1.5

const SPREAD = 7.2 // scene units at 1 km
const MIN_GAP = 2.7 // shops closer than this would overlap

// Square-root spacing: shops beside the campus stay readable, and the km rings use the same scale.
export const ringRadius = (km) => SPREAD * Math.sqrt(km)

// Scene position of every shop: x = east, z = south. Overlapping neighbours are pushed apart.
export function placeShops(stores) {
  const points = stores.map((store) => {
    const km = Math.hypot(store.east_km, store.north_km)
    const scale = km > 0 ? ringRadius(km) / km : 0
    return { id: store.store_id, x: store.east_km * scale, z: -store.north_km * scale }
  })
  for (let round = 0; round < 40; round += 1) {
    let moved = false
    for (let a = 0; a < points.length; a += 1) {
      for (let b = a + 1; b < points.length; b += 1) {
        const dx = points[b].x - points[a].x
        const dz = points[b].z - points[a].z
        const gap = Math.hypot(dx, dz)
        if (gap >= MIN_GAP - 0.001) continue
        // Two shops at the same point have no direction between them, so pick one.
        const ux = gap > 0 ? dx / gap : 1
        const uz = gap > 0 ? dz / gap : 0
        const push = (MIN_GAP - gap) / 2
        points[a].x -= ux * push
        points[a].z -= uz * push
        points[b].x += ux * push
        points[b].z += uz * push
        moved = true
      }
    }
    if (!moved) break
  }
  return points
}

// Heights (0..1) of the crates on one shop; the top crate is cut to show the remainder.
export function crateFills(value, perCrate) {
  const crates = Math.max(0, Number(value) || 0) / perCrate
  const whole = Math.floor(crates)
  const rest = crates - whole
  return [...Array(whole).fill(1), ...(rest > 0.01 ? [rest] : [])]
}

export const stackHeight = (value, perCrate) =>
  SHOP_HEIGHT + crateFills(value, perCrate).reduce((sum, fill) => sum + fill * CRATE.height, 0)

// One line that says what the data shows, or null when there is nothing worth saying.
export function headline(stores) {
  if (stores.length < 2) return null
  const nearest = stores.reduce((a, b) => (b.distance_km < a.distance_km ? b : a))
  const cheapest = stores.reduce((a, b) => (b.best_prices > a.best_prices ? b : a))
  if (cheapest.best_prices === 0) return null
  return { nearest, cheapest, same: nearest.store_id === cheapest.store_id }
}
