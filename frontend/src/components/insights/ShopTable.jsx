import { km } from '../../format'
import OpenTag from '../OpenTag'
import { METRICS } from './layout'

// The same numbers as the 3D scene, as a table. Choosing a row also selects the shop in the scene.
export default function ShopTable({ stores, metric, selectedId, onSelect }) {
  const rows = [...stores].sort((a, b) => b[metric] - a[metric] || a.distance_km - b.distance_km)
  return (
    <section className="card">
      <h2 className="first">Shop by shop</h2>
      <p className="muted small">Sorted by {METRICS[metric].label.toLowerCase()}. Choose a shop to find it in the scene.</p>
      <div className="table-scroll">
        <table className="shop-table">
          <thead>
            <tr>
              <th scope="col">Shop</th>
              <th scope="col" className="num">Distance</th>
              {Object.entries(METRICS).map(([key, { label }]) => (
                <th key={key} scope="col" className={`num ${key === metric ? 'sorted' : ''}`} aria-sort={key === metric ? 'descending' : undefined}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((store) => (
              <tr key={store.store_id} className={store.store_id === selectedId ? 'selected' : ''}>
                <th scope="row">
                  <button type="button" className="link-button" aria-pressed={store.store_id === selectedId} onClick={() => onSelect(store.store_id)}>
                    {store.name}
                  </button>
                  {!store.is_open && <OpenTag isOpen={false} />}
                </th>
                <td className="num">{km(store.distance_km)}</td>
                {Object.keys(METRICS).map((key) => (
                  <td key={key} className={`num ${key === metric ? 'sorted' : ''}`}>{store[key].toLocaleString('en-IN')}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
