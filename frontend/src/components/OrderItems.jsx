import { rupees } from '../format'

// The lines and total of one order. The amounts come from the backend.
export default function OrderItems({ order }) {
  return (
    <table className="items-table">
      <tbody>
        {order.items.map((item) => (
          <tr key={item.product_id}>
            <td>{item.qty} × {item.name} <span className="muted">({item.unit})</span></td>
            <td className="num">{rupees(item.line_total)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th>Total</th>
          <th className="num">{rupees(order.total_amount)}</th>
        </tr>
      </tfoot>
    </table>
  )
}
