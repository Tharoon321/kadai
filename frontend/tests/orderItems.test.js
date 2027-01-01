import assert from 'node:assert/strict'
import { test } from 'node:test'
import { orderItems } from '../src/orderItems.js'

test('the same product on two lines becomes one order item', () => {
  const lines = [{ product_id: 7, qty: 2 }, { product_id: 9, qty: 1 }, { product_id: 7, qty: 3 }]
  assert.deepEqual(orderItems(lines), [{ productId: 7, qty: 5 }, { productId: 9, qty: 1 }])
})
