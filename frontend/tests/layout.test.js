import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CRATE, crateFills, headline, placeShops, ringRadius, SHOP_HEIGHT, stackHeight } from '../src/components/insights/layout.js'

const shop = (store_id, east_km, north_km, extra = {}) => ({
  store_id, east_km, north_km, distance_km: Math.hypot(east_km, north_km), best_prices: 0, ...extra,
})

test('a shop sits on the ring of its distance, north away from the camera', () => {
  const [east, north] = placeShops([shop(1, 1, 0), shop(2, 0, 2)])
  assert.ok(Math.abs(east.x - ringRadius(1)) < 1e-9)
  assert.ok(Math.abs(north.z + ringRadius(2)) < 1e-9)
})

test('shops that share a spot are pushed apart', () => {
  const [a, b] = placeShops([shop(1, 1, 1), shop(2, 1, 1)])
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2.6)
})

test('the top crate shows the remainder and zero means no crates', () => {
  const fills = crateFills(250, 100)
  assert.deepEqual(fills, [1, 1, 0.5])
  assert.deepEqual(crateFills(0, 1), [])
  assert.deepEqual(crateFills(null, 1), [])
  assert.equal(stackHeight(0, 1), SHOP_HEIGHT)
  assert.ok(Math.abs(stackHeight(2, 1) - (SHOP_HEIGHT + 2 * CRATE.height)) < 1e-9)
})

test('the headline compares the nearest shop with the one that has most best prices', () => {
  const result = headline([shop(1, 0.1, 0, { best_prices: 2 }), shop(2, 3, 0, { best_prices: 9 })])
  assert.equal(result.nearest.store_id, 1)
  assert.equal(result.cheapest.store_id, 2)
  assert.equal(result.same, false)
  assert.equal(headline([]), null)
  assert.equal(headline([shop(1, 0, 0), shop(2, 1, 0)]), null)
})
