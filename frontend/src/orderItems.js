// The products of an order. Two lines can be the same product ("thakkali" and "tomato"),
// and an order may have each product only once, so their quantities are added up.
export function orderItems(lines) {
  const qty = new Map()
  for (const line of lines) qty.set(line.product_id, (qty.get(line.product_id) || 0) + line.qty)
  return [...qty].map(([productId, count]) => ({ productId, qty: count }))
}
