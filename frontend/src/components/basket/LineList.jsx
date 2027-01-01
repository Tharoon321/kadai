// The products bought at one place, with a search link and the price's origin for online apps.
import { ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { dateTime, rupees } from '../../format'
import OnlinePriceForm from './OnlinePriceForm'

export function PriceSource({ line }) {
  if (line.source === 'sample') return <span className="tag tag-sample">Sample price</span>
  if (line.source === 'customer') return <span className="tag tag-open" title={dateTime(line.priced_at)}>Added by a customer</span>
  return null
}

// onPriceSaved: leave it out to hide the "Update price" buttons.
export default function LineList({ place, lines, onPriceSaved }) {
  const [editing, setEditing] = useState(null) // pos of the line whose price is being updated

  return (
    <ul className="plain-list line-list">
      {lines.map((line) => (
        <li key={line.pos}>
          <div className="line">
            <span>
              {line.qty} × {line.product_name} <span className="muted">({line.unit})</span>
              {line.qty > 1 && <span className="muted small"> at {rupees(line.unit_price)}</span>}
            </span>
            <strong>{rupees(line.line_total)}</strong>
          </div>
          {place.type === 'online' && (
            <div className="line-extra">
              <PriceSource line={line} />
              <a href={line.url} target="_blank" rel="noreferrer">
                Find in {place.name} <ExternalLink size={13} className="icon" aria-hidden="true" />
              </a>
              {onPriceSaved && editing !== line.pos && (
                <button type="button" className="link-button" onClick={() => setEditing(line.pos)}>Update price</button>
              )}
            </div>
          )}
          {editing === line.pos && (
            <OnlinePriceForm
              place={place} name={line.name} unit={line.unit} price={line.unit_price}
              onSaved={onPriceSaved} onCancel={() => setEditing(null)}
            />
          )}
        </li>
      ))}
    </ul>
  )
}
