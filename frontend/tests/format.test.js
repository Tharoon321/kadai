import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clock, isFinished, km, rupees } from '../src/format.js'

test('money is shown in rupees with Indian grouping', () => {
  assert.equal(rupees(120000), '₹1,20,000.00')
  assert.equal(rupees('28.5'), '₹28.50')
})

test('distances and times are short', () => {
  assert.equal(km(2.16), '2.2 km')
  assert.equal(clock('00:30:00'), '12:30 AM')
  assert.equal(clock('21:00:00'), '9:00 PM')
  assert.equal(clock(null), '')
})

test('an order is finished at the last step of its own delivery mode', () => {
  assert.equal(isFinished({ delivery_mode: 'pickup', status: 'picked_up' }), true)
  assert.equal(isFinished({ delivery_mode: 'app_delivery', status: 'picked_up' }), false)
  assert.equal(isFinished({ delivery_mode: 'app_delivery', status: 'cancelled' }), true)
})
