import { Link } from 'react-router-dom'
import { rupees } from '../../format'

// Bars: how much more the dearest shop charges than the cheapest for the same item.
export default function PriceGaps({ gaps }) {
  const widest = Math.max(...gaps.map((gap) => Number(gap.gap_percent)))
  return (
    <section className="card">
      <h2 className="first">Where comparing pays most</h2>
      <p className="muted small">How much more the dearest shop charges than the cheapest, for the same item and unit.</p>
      {gaps.length === 0 ? (
        <p>No item is sold by two shops at different prices yet.</p>
      ) : (
        <ol className="gaps">
          {gaps.map((gap, order) => (
            <li key={`${gap.name}-${gap.unit}`}>
              <div className="gap-head">
                <Link to={`/search?q=${encodeURIComponent(gap.name)}`} className="capitalize">{gap.name}</Link>
                <span className="muted small">
                  {rupees(gap.lowest)} to {rupees(gap.highest)} per {gap.unit}, {gap.shop_count} shops
                </span>
              </div>
              <div className="gap-track">
                <span
                  className="gap-bar"
                  style={{ width: `${(Number(gap.gap_percent) / widest) * 100}%`, animationDelay: `${order * 70}ms` }}
                />
                <span className="gap-value">{Number(gap.gap_percent).toLocaleString('en-IN', { maximumFractionDigits: 1 })}%</span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
