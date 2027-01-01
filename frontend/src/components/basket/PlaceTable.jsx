// Every shop and online app that has something from the list, best first.
import { Fragment, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { km, rupees } from '../../format'
import OpenTag from '../OpenTag'
import LineList from './LineList'
import OnlinePriceForm from './OnlinePriceForm'
import OrderForm from './OrderForm'

function MissingOnline({ place, item, unit, onPriceSaved }) {
  const [adding, setAdding] = useState(false)
  return (
    <li>
      <span className="muted">{item}: no price yet. </span>
      {adding
        ? <OnlinePriceForm place={place} name={item} unit={unit} onSaved={onPriceSaved} onCancel={() => setAdding(false)} />
        : <button type="button" className="link-button" onClick={() => setAdding(true)}>Add price</button>}
    </li>
  )
}

function Details({ place, units, ordering, onPriceSaved }) {
  const navigate = useNavigate()
  const online = place.type === 'online'
  return (
    <>
      <LineList place={place} lines={place.matched_items} onPriceSaved={online ? onPriceSaved : undefined} />
      {online && (
        <>
          <ul className="plain-list">
            {place.items_missing.map((item) => (
              <MissingOnline key={item} place={place} item={item} unit={units[item]} onPriceSaved={onPriceSaved} />
            ))}
          </ul>
          <p className="muted small">
            Products {rupees(place.items_total)} + delivery and handling {rupees(place.fees)}.
            {place.free_delivery_above && ` Free delivery from ${rupees(place.free_delivery_above)}.`}
          </p>
        </>
      )}
      {ordering && (
        <>
          {place.items_missing.length > 0 && (
            <p className="warning">This shop doesn't have: {place.items_missing.join(', ')}. Your order will be {rupees(place.total)} without them.</p>
          )}
          <OrderForm
            storeId={place.id} lines={place.matched_items} total={place.total}
            onPlaced={(order) => navigate(`/orders/${order.order_id}`, { state: { message: order.message } })}
          />
        </>
      )}
    </>
  )
}

// units: { item name: pack size compared }
export default function PlaceTable({ places, singleKey, units, onPriceSaved }) {
  const [openKey, setOpenKey] = useState(null)
  const [orderKey, setOrderKey] = useState(null)

  return (
    <table className="compare-table">
      <thead>
        <tr>
          <th>Place</th>
          <th>Items</th>
          <th>Missing</th>
          <th className="num">Total with fees</th>
          <th><span className="visually-hidden">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        {places.map((place) => {
          const online = place.type === 'online'
          const open = openKey === place.key
          return (
            <Fragment key={place.key}>
              <tr className={place.key === singleKey ? 'best' : ''}>
                <td data-label="Place">
                  {place.key === singleKey && <span className="tag tag-best">Best single place</span>}{' '}
                  {online ? <strong>{place.name}</strong> : <Link to={`/store/${place.id}`}>{place.name}</Link>}
                  <div className="muted small">
                    {online
                      ? <><span className="tag tag-online">Online</span> about {place.eta_minutes} min</>
                      : <>{km(place.distance_km)} · <OpenTag isOpen={place.is_open} /></>}
                  </div>
                </td>
                <td data-label="Items">
                  {place.items_found} of {place.items_found + place.items_missing.length}
                  {place.complete && <span className="tick"> ✓ all</span>}
                </td>
                <td data-label="Missing">{place.items_missing.length ? place.items_missing.join(', ') : '—'}</td>
                <td data-label="Total with fees" className="num price">
                  {rupees(place.total)}
                  {place.below_minimum > 0 && <div className="small below-minimum">Add {rupees(place.below_minimum)} more to order</div>}
                </td>
                <td className="actions">
                  <div className="actions-inner">
                    <button type="button" className="link-button" aria-expanded={open} onClick={() => { setOpenKey(open ? null : place.key); setOrderKey(null) }}>
                      {open ? 'Hide items' : 'See items'}
                    </button>
                    {!online && place.is_open && (
                      <button type="button" className="button small" onClick={() => { setOpenKey(place.key); setOrderKey(place.key) }}>
                        Order here
                      </button>
                    )}
                  </div>
                </td>
              </tr>
              {open && (
                <tr className="detail-row">
                  <td colSpan={5}><Details place={place} units={units} ordering={orderKey === place.key} onPriceSaved={onPriceSaved} /></td>
                </tr>
              )}
            </Fragment>
          )
        })}
      </tbody>
    </table>
  )
}
