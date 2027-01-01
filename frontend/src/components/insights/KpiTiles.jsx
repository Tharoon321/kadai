import { ArrowLeftRight, Boxes, Package, Store } from 'lucide-react'
import CountUp from './CountUp'

const count = (number, one, many) => `${number.toLocaleString('en-IN')} ${number === 1 ? one : many}`

export default function KpiTiles({ totals }) {
  const tiles = [
    { icon: Store, label: 'Shops listed', value: totals.stores, note: `${totals.open_now} open now` },
    { icon: Package, label: 'Products', value: totals.products, note: `${count(totals.stock_units, 'unit', 'units')} in stock` },
    {
      icon: ArrowLeftRight, label: 'Average price gap', value: Number(totals.average_gap), decimals: 1, suffix: '%',
      note: `across ${count(totals.compared_items, 'item', 'items')} sold by 2 or more shops`,
    },
    { icon: Boxes, label: 'Orders placed', value: totals.orders, note: `${count(totals.partners_on_duty, 'delivery partner', 'delivery partners')} on duty` },
  ]
  return (
    <dl className="kpis">
      {tiles.map(({ icon: Icon, label, value, decimals, suffix, note }) => (
        <div key={label} className="card kpi">
          <dt><Icon size={17} aria-hidden="true" /> {label}</dt>
          <dd className="kpi-value"><CountUp value={value} decimals={decimals} suffix={suffix} /></dd>
          <dd className="muted small">{note}</dd>
        </div>
      ))}
    </dl>
  )
}
