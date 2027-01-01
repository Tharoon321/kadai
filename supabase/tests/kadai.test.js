// The whole Kadai flow, run against the real SQL files. Tests run in order and share one database.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createDatabase, readSql } from './database.js'

const VIT = [12.84, 80.15]
const KARTHIK = 'a0000000-0000-4000-8000-000000000001'
const SELVI = 'a0000000-0000-4000-8000-000000000002'
const CUSTOMER = 'c0000000-0000-4000-8000-000000000001'
const SHOPKEEPER = 'c0000000-0000-4000-8000-000000000002'
const ADMIN = 'c0000000-0000-4000-8000-000000000003'
const RIDER = 'c0000000-0000-4000-8000-000000000004'

let db, rows, value
before(async () => ({ db, rows, value } = await createDatabase()))
after(() => db.close())

const storeId = (name) => value('select store_id from stores where name = $1', [name])
const productId = (store, name) =>
  value('select product_id from products join stores s using (store_id) where s.name = $1 and name_normalized = $2', [store, name])
const stock = (id) => value('select quantity from products where product_id = $1', [id])
const search = (query, radius = 5, sort = 'distance') =>
  rows('select * from search_nearby($1, $2, $3, $4, $5)', [query, ...VIT, radius, sort])
const prices = async (query) => (await search(query, 5, 'price')).map((r) => Number(r.price))
const placeOrder = (store, mode, products, quantities) =>
  value('select place_order($1, $2, $3, $4::bigint[], $5::int[])', [CUSTOMER, store, mode, products, quantities])
const moveOrder = async (id, ...steps) => {
  for (let i = 1; i < steps.length; i++) await rows('select set_order_status($1, $2, $3)', [id, steps[i - 1], steps[i]])
}
const unread = (user, type) => value('select count(*)::int from notifications where user_id = $1 and type = $2', [user, type])
const available = (partner) => value('select is_available from delivery_partners where partner_id = $1', [partner])

async function signUp(id, email, meta) {
  await rows(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [id, email, JSON.stringify(meta)])
  return (await rows('select * from profiles where user_id = $1', [id]))[0]
}

test('the function and online files can be run again', async () => {
  const count = () => value('select count(*)::int from online_prices')
  const before = await count()
  for (const file of ['functions.sql', 'online.sql', 'online_seed.sql']) await db.exec(readSql(file))
  assert.equal(await count(), before)
})

test('seed data is complete', async () => {
  assert.equal(await value('select count(*)::int from stores'), 10)
  assert.equal(await value('select count(*)::int from products'), 176)
  assert.equal(await value('select count(*)::int from delivery_partners'), 3)
})

test('search sorts by distance and by price', async () => {
  assert.deepEqual((await search('tomato')).map((r) => r.store_name),
    ['Pasumai Vegetables', 'Uzhavan Fresh Vegetables', 'Sri Lakshmi Provision Store'])
  assert.deepEqual(await prices('tomato'), [28, 30, 34])
})

test('search tolerates typos and partial names', async () => {
  assert.deepEqual(await prices('tomoto'), [28, 30, 34])
  assert.deepEqual(await prices('paracetmol'), [16, 18, 30, 32])
  assert.deepEqual(await prices('batery'), [18, 19, 20, 20, 22])
  assert.deepEqual(await prices('milk'), [25, 26])
})

test('search respects radius and stock', async () => {
  assert.equal((await search('tomato', 2)).length, 2)
  assert.deepEqual((await search('lab coat')).map((r) => r.store_name), ['Campus Corner Stationery & Xerox'])
})

test('search rejects bad input', async () => {
  await assert.rejects(search('tomato', 5, 'rating'), /sort_by must be distance or price/)
  await assert.rejects(search('   '), /empty/)
  await assert.rejects(search('tomato', 0), /radius_km/)
})

test('blocked and suspended shops are hidden until the suspension ends', async () => {
  const set = (status, until) =>
    rows(`update stores set status = $1, suspended_until = ${until} where name = 'Uzhavan Fresh Vegetables'`, [status])
  await set('blocked', 'null')
  assert.equal((await search('tomato')).length, 2)
  await set('suspended', "now() + interval '7 days'")
  assert.equal((await search('tomato')).length, 2)
  await set('suspended', "now() - interval '1 minute'")
  assert.equal((await search('tomato')).length, 3)
  await set('active', 'null')
  await assert.rejects(rows("update stores set status = 'suspended' where name = 'Nalam Pharmacy'"), /stores_suspension_check/)
})

test('latitude and longitude are not swapped', async () => {
  const [store] = await rows('select lat, lng from get_stores($1)', [await storeId('Annai Kirana Stores')])
  assert.ok(Math.abs(store.lat - 12.8395) < 1e-9 && Math.abs(store.lng - 80.156) < 1e-9)
  const [partner] = await rows('select * from get_partner($1)', [SELVI])
  assert.ok(Math.abs(partner.lat - 12.836) < 1e-9 && partner.is_available)
})

const compare = (items, qty = null, units = null) =>
  rows('select * from compare_basket($1::text[], 12.84, 80.15, 5, $2::int[], $3::text[])', [items, qty, units])
const line = (result, seller, item) =>
  result.find((r) => r.seller_name === seller)?.matched_items.find((l) => l.item === item)

test('basket compare ranks complete baskets first', async () => {
  const result = await compare(['tomato', 'onion', 'toned milk', 'eggs'])
  const shops = result.filter((r) => r.seller_type === 'shop')
  assert.deepEqual(shops.map((r) => [r.seller_name, r.items_found, Number(r.basket_total)]), [
    ['Sri Lakshmi Provision Store', 4, 173],
    ['Uzhavan Fresh Vegetables', 2, 64],
    ['Pasumai Vegetables', 2, 68],
    ['Annai Kirana Stores', 2, 104],
  ])
  assert.deepEqual(shops[1].items_missing, ['toned milk', 'eggs'])
  const [best] = (await compare(['tomato', 'eggs'], [2, 1])).filter((r) => r.seller_type === 'shop')
  assert.equal(Number(best.basket_total), 2 * 34 + 72)
})

test('a basket item is never swapped for a different product', async () => {
  const wrong = ['tomato ketchup', 'milk powder', 'washing powder', 'green tea', 'lemon soap', 'coconut oil',
    'potato chips', 'bourbon biscuits', '9v battery', 'paracetamol 250']
  for (const item of wrong) assert.deepEqual(await compare([item]), [], item)
  const same = { 'brown eggs': 'eggs', 'colgate toothpaste': 'toothpaste', 'ponni boiled rice': 'ponni rice',
    'tooth paste': 'toothpaste', 'green chilly': 'green chilli', tomatto: 'tomato', egg: 'eggs' }
  for (const [item, name] of Object.entries(same)) {
    const names = new Set((await compare([item])).flatMap((r) => r.matched_items.map((l) => l.name)))
    assert.deepEqual([...names], [name], item)
  }
})

test('every online app is compared with its fees and a search link', async () => {
  const online = (await compare(['tomato', 'onion'])).filter((r) => r.seller_type === 'online')
  assert.deepEqual(online.map((r) => r.seller_name).sort(),
    ['Amazon Now', 'BigBasket', 'Blinkit', 'Flipkart Minutes', 'Swiggy Instamart', 'Zepto'])
  for (const app of online) {
    assert.ok(app.eta_minutes > 0 && app.distance_km === null && app.search_url.includes('{q}'))
    assert.ok(app.matched_items.every((l) => l.source === 'sample'))
  }
  await rows("update online_platforms set is_active = false where name = 'Zepto'")
  assert.ok(!(await compare(['tomato'])).some((r) => r.seller_name === 'Zepto'))
  await rows("update online_platforms set is_active = true where name = 'Zepto'")
})

test('pack sizes are converted, so everybody is compared on the same amount', async () => {
  const tomato = line(await compare(['tomato']), 'Zepto', 'tomato') // sells 500 g; shops sell 1 kg
  assert.deepEqual([tomato.wanted_unit, tomato.unit, tomato.qty, tomato.line_total], ['1 kg', '500 g', 2, 38])
  const eggs = line(await compare(['eggs'], [1], ['6 pc']), 'Annai Kirana Stores', 'eggs')
  assert.deepEqual([eggs.unit, eggs.qty], ['1 dozen', 1]) // a dozen is the smallest pack there
  const rice = line(await compare(['ponni rice'], [1], ['5 kg']), 'Blinkit', 'ponni rice')
  assert.deepEqual([rice.unit, rice.qty, rice.line_total], ['5 kg', 1, 329]) // cheaper than 5 x 1 kg
  assert.equal((await compare(['bread'], [1], ['1 kg'])).length, 0) // packs can't be weighed
})

test('a weak match loses to sellers that have the real item', async () => {
  await rows("delete from products where name_normalized = 'onion' and store_id = $1", [await storeId('Pasumai Vegetables')])
  assert.equal(line(await compare(['onion']), 'Pasumai Vegetables', 'onion'), undefined) // not 'small onion'
  await rows(`insert into products (store_id, name_raw, name_normalized, unit, price, quantity)
              values ($1, 'Big Onion', 'onion', '1 kg', 38, 100)`, [await storeId('Pasumai Vegetables')])
})

test('basket compare rejects bad input', async () => {
  await assert.rejects(compare([]), /between 1 and 30/)
  await assert.rejects(compare(['tomato'], [0]), /at least 1/)
  await assert.rejects(compare(['tomato', 'onion'], [1]), /p_qty/)
  await assert.rejects(compare(['tomato'], [1], ['1 kg', '1 kg']), /p_units/)
})

test('the nearest free partner is found and off-duty ones are skipped', async () => {
  const nearest = async (store) =>
    (await rows('select full_name from nearest_available_partner($1)', [await storeId(store)]))[0].full_name
  assert.equal(await nearest('Annai Kirana Stores'), 'Selvi M')
  assert.equal(await nearest('Thangam Hardwares'), 'Karthik R')
})

test('signing up creates a profile, and never an admin', async () => {
  assert.equal((await signUp(CUSTOMER, 'cust@kadai.test', { full_name: 'Priya', phone: '9000000301', role: 'customer' })).role, 'customer')
  const shopkeeper = await signUp(SHOPKEEPER, 'shop@kadai.test', { full_name: 'Murugan', phone: '9000000301', role: 'shopkeeper' })
  assert.deepEqual([shopkeeper.role, shopkeeper.phone], ['shopkeeper', null]) // duplicate phone dropped, signup still works
  assert.equal((await signUp(ADMIN, 'admin@kadai.test', { role: 'admin' })).role, 'customer')
  await rows("update profiles set role = 'admin' where user_id = $1", [ADMIN])
  await signUp(RIDER, 'rider@kadai.test', { full_name: 'Ravi', role: 'delivery' })
  assert.equal(await available(RIDER), false)
})

test('customers can add online prices, and they expire', async () => {
  const zepto = await value("select platform_id from online_platforms where name = 'Zepto'")
  const report = (name, unit, price) => value('select report_online_price($1, $2, $3, $4, $5)', [zepto, name, unit, price, CUSTOMER])
  const zeptoTomato = async () => line(await compare(['tomato']), 'Zepto', 'tomato')

  const id = await report('tomato', '500 g', 25)
  assert.deepEqual([(await zeptoTomato()).unit_price, (await zeptoTomato()).source], [25, 'customer'])
  await rows("update online_prices set created_at = now() - interval '8 days' where price_id = $1", [id])
  assert.deepEqual([(await zeptoTomato()).unit_price, (await zeptoTomato()).source], [19, 'sample'])

  await report('Jaggery', '500 g', 60) // new to this app
  assert.equal(line(await compare(['jaggery']), 'Zepto', 'jaggery').product_name, 'Jaggery')

  await assert.rejects(report('tomato', '500 g', 1900), /very different/)
  await assert.rejects(report('tomato', 'half kilo', 20), /online_products_unit_check/)
  await assert.rejects(value('select report_online_price(999, $1, $2, 20, $3)', ['tomato', '500 g', CUSTOMER]), /not found/)
  await assert.rejects(rows("insert into online_prices (online_product_id, price, source) select online_product_id, 5, 'customer' from online_products limit 1"), /reporter_check/)
})

test('role triggers protect owners and partners', async () => {
  await assert.rejects(rows('update stores set owner_id = $1 where store_id = 1', [CUSTOMER]), /role shopkeeper/)
  await assert.rejects(rows('insert into delivery_partners (partner_id) values ($1)', [CUSTOMER]), /role delivery/)
  await rows("update stores set owner_id = $1, open_time = '00:00', close_time = '23:59:59' where name = 'Annai Kirana Stores'", [SHOPKEEPER])
})

test('placing an order updates everything together', async () => {
  const [annai, sugar, milk] = [await storeId('Annai Kirana Stores'), await productId('Annai Kirana Stores', 'sugar'), await productId('Annai Kirana Stores', 'toned milk')]
  const id = await placeOrder(annai, 'pickup', [sugar, milk], [2, 1])
  const [order] = await rows('select * from orders where order_id = $1', [id])
  assert.equal(Number(order.total_amount), 2 * 48 + 26)
  assert.match(order.pickup_code, /^\d{4}$/)
  assert.deepEqual([await stock(sugar), await stock(milk)], [58, 39])
  assert.equal(await unread(SHOPKEEPER, 'order'), 1)

  await moveOrder(id, 'placed', 'confirmed', 'packed', 'picked_up')
  assert.equal(await unread(CUSTOMER, 'order'), 3)
  await assert.rejects(moveOrder(id, 'placed', 'confirmed'), /no longer placed/)
  await assert.rejects(rows("update orders set status = 'delivered' where order_id = $1", [id]), /orders_mode_status_check/)
})

test('a rejected order changes nothing', async () => {
  const [annai, sugar] = [await storeId('Annai Kirana Stores'), await productId('Annai Kirana Stores', 'sugar')]
  const count = () => value('select count(*)::int from orders')
  const before = await count()
  await assert.rejects(placeOrder(annai, 'pickup', [sugar], [1000]), /not enough stock: Sugar \(wanted 1000, in stock 58\)/)
  await assert.rejects(placeOrder(annai, 'pickup', [sugar, sugar], [1, 1]), /unique/)
  await assert.rejects(placeOrder(annai, 'pickup', [await productId('Pasumai Vegetables', 'tomato')], [1]), /not enough stock/)
  assert.deepEqual([await count(), await stock(sugar)], [before, 58])
})

test('cancelling returns the stock', async () => {
  const [annai, sugar] = [await storeId('Annai Kirana Stores'), await productId('Annai Kirana Stores', 'sugar')]
  const id = await placeOrder(annai, 'store_delivery', [sugar], [5])
  assert.equal(await stock(sugar), 53)
  await moveOrder(id, 'placed', 'cancelled')
  assert.equal(await stock(sugar), 58)
})

test('partners are assigned once each and freed afterwards', async () => {
  const [annai, sugar] = [await storeId('Annai Kirana Stores'), await productId('Annai Kirana Stores', 'sugar')]
  const delivery = async (id) => (await rows('select * from deliveries where order_id = $1', [id]))[0]
  const [first, second, third] = [
    await placeOrder(annai, 'app_delivery', [sugar], [1]),
    await placeOrder(annai, 'app_delivery', [sugar], [1]),
    await placeOrder(annai, 'app_delivery', [sugar], [1]),
  ]
  assert.equal((await delivery(first)).partner_id, SELVI)
  assert.equal((await delivery(second)).partner_id, KARTHIK)
  assert.equal((await delivery(third)).status, 'unassigned')
  assert.equal(await available(SELVI), false)
  assert.equal(await unread(SELVI, 'delivery'), 1)
  await assert.rejects(rows("update deliveries set partner_id = $1, status = 'assigned', assigned_at = now() where order_id = $2", [SELVI, third]), /one_active_per_partner/)

  await moveOrder(first, 'placed', 'confirmed', 'packed', 'picked_up', 'out_for_delivery', 'delivered')
  const done = await delivery(first)
  assert.ok(done.status === 'delivered' && done.picked_up_at && done.delivered_at)
  assert.equal(await available(SELVI), true)

  assert.equal(await value('select assign_partner($1)', [third]), SELVI)
  await moveOrder(third, 'placed', 'cancelled')
  assert.equal(await available(SELVI), true)
  assert.equal((await delivery(third)).status, 'cancelled')
})

test('only real price changes are logged', async () => {
  const tomato = await productId('Pasumai Vegetables', 'tomato')
  await rows('update products set price = 32 where product_id = $1', [tomato])
  await rows('update products set price = 32, quantity = quantity where product_id = $1', [tomato])
  const history = await rows('select old_price, new_price from price_history where product_id = $1', [tomato])
  assert.deepEqual(history.map((h) => [Number(h.old_price), Number(h.new_price)]), [[30, 32]])
  await rows('update products set price = 30 where product_id = $1', [tomato])
})

test('complaints and penalties', async (t) => {
  const pasumai = await storeId('Pasumai Vegetables')
  const tomato = await productId('Pasumai Vegetables', 'tomato')
  await rows('update stores set owner_id = $1 where store_id = $2', [SHOPKEEPER, pasumai])
  const complain = (store = pasumai) =>
    value(`insert into complaints (customer_id, store_id, product_id, claimed_price, app_price_at_time)
           values ($1, $2, $3, 36, 30) returning complaint_id`, [CUSTOMER, store, tomato])
  const penalise = (complaint, type, admin = ADMIN, fine = null) =>
    value('select apply_penalty($1, $2, $3, $4, $5)', [pasumai, complaint, type, admin, fine])
  const store = async () => (await rows('select * from stores where store_id = $1', [pasumai]))[0]
  const [approved, dismissed, open] = [await complain(), await complain(), await complain()]

  await t.test('are decided once, by an admin, and counted by the view', async () => {
    await assert.rejects(complain(await storeId('Annai Kirana Stores')), /complaints_product_fk/)
    await rows("select resolve_complaint($1, $2, 'approved')", [approved, ADMIN])
    await rows("select resolve_complaint($1, $2, 'dismissed')", [dismissed, ADMIN])
    await assert.rejects(rows("select resolve_complaint($1, $2, 'dismissed')", [approved, ADMIN]), /not pending/)
    await assert.rejects(rows("select resolve_complaint($1, $2, 'approved')", [open, CUSTOMER]), /role admin/)
    assert.equal(await unread(CUSTOMER, 'complaint'), 2)
    assert.equal(await value('select approved_last_90_days::int from store_complaint_stats where store_id = $1', [pasumai]), 1)
  })

  await t.test('a fine changes status, wallet and notifications together', async () => {
    await penalise(approved, 'fine', ADMIN, 500)
    assert.deepEqual([(await store()).status, Number((await store()).wallet_balance)], ['warned', 500])
    assert.match(await value("select message from notifications where user_id = $1 and type = 'penalty'", [SHOPKEEPER]), /New balance: Rs 500\.00/)
  })

  await t.test('invalid penalties are refused', async () => {
    await assert.rejects(penalise(approved, 'warning'), /penalties_complaint_key/)
    await assert.rejects(penalise(dismissed, 'warning'), /not an approved complaint/)
    await assert.rejects(penalise(null, 'fine'), /penalties_fine_check/)
    await assert.rejects(penalise(null, 'warning', CUSTOMER), /role admin/)
  })

  await t.test('a penalty never makes the status milder', async () => {
    await penalise(null, 'suspend')
    assert.equal((await store()).status, 'suspended')
    assert.equal((await search('tomato')).length, 2)
    await penalise(null, 'block')
    await penalise(null, 'warning')
    assert.equal((await store()).status, 'blocked')
  })

  await t.test('an admin can reinstate the shop', async () => {
    await rows('select reinstate_store($1)', [pasumai])
    assert.equal((await store()).status, 'active')
    await assert.rejects(rows('select reinstate_store($1)', [pasumai]), /already active/)
  })
})

test('deleting products keeps history intact', async () => {
  await assert.rejects(rows('delete from products where product_id = $1', [await productId('Annai Kirana Stores', 'sugar')]), /order_items/)
  const balm = await productId('Nalam Pharmacy', 'pain relief balm')
  const nalam = await storeId('Nalam Pharmacy')
  const complaint = await value(`insert into complaints (customer_id, store_id, product_id, claimed_price, app_price_at_time)
    values ($1, $2, $3, 50, 45) returning complaint_id`, [CUSTOMER, nalam, balm])
  await rows('delete from products where product_id = $1', [balm])
  const [kept] = await rows('select store_id, product_id from complaints where complaint_id = $1', [complaint])
  assert.deepEqual([kept.store_id, kept.product_id], [nalam, null])
})

test('platform_insights adds up and stays public-safe', async () => {
  const insights = await value('select platform_insights()')
  const { totals, stores, price_gaps: gaps } = insights
  assert.equal(totals.stores, 10)
  assert.equal(stores.reduce((sum, s) => sum + s.products, 0), totals.products)
  assert.equal(stores.reduce((sum, s) => sum + s.stock_units, 0), totals.stock_units)
  assert.doesNotMatch(JSON.stringify(insights), /wallet|owner|customer|phone/)

  // The drawing offsets agree with the real distance, and point the right way.
  for (const s of stores) assert.ok(Math.abs(Math.hypot(s.east_km, s.north_km) - s.distance_km) < 0.02, s.name)
  const kandigai = stores.find((s) => s.name === 'Thangam Hardwares') // north-west of VIT
  assert.ok(kandigai.east_km < 0 && kandigai.north_km > 0)

  assert.ok(gaps.length === 8 && gaps.every((g, i) => i === 0 || gaps[i - 1].gap_percent >= g.gap_percent))
  for (const g of gaps) assert.ok(Math.abs(((g.highest - g.lowest) / g.lowest) * 100 - g.gap_percent) < 0.06)
})
