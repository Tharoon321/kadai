import { useState } from 'react'
import { Link } from 'react-router-dom'
import { createStore, storeReports, updateStore } from '../../api'
import OpenTag from '../../components/OpenTag'
import StatusMessage from '../../components/StatusMessage'
import StoreForm from '../../components/StoreForm'
import { clock, dateTime, rupees, words } from '../../format'
import { useApi } from '../../useApi'
import StoreSwitcher from './StoreSwitcher'
import { useShopStores } from './useShopStores'

function StatusBanner({ store }) {
  if (store.status === 'warned') {
    return <p className="warning">⚠️ Your shop has a warning. More upheld price complaints lead to fines and suspension.</p>
  }
  if (store.status === 'suspended') {
    return (
      <StatusMessage type="error" title="Your shop is suspended">
        It is hidden from search until {dateTime(store.suspended_until)}.
      </StatusMessage>
    )
  }
  if (store.status === 'blocked') {
    return <StatusMessage type="error" title="Your shop is blocked">It doesn't show on Kadai. Contact the Kadai team.</StatusMessage>
  }
  return null
}

// Complaints and penalties for the shop. Customers' names are not shown.
function TrustSection({ storeId }) {
  const { loading, error, data, retry } = useApi(() => storeReports(storeId), [storeId])
  if (loading && !data) return <StatusMessage type="loading" title="Loading complaints and penalties…" />
  if (error) {
    return (
      <StatusMessage type="error" title="Couldn't load complaints" action={<button type="button" className="button" onClick={retry}>Try again</button>}>
        {error.message}
      </StatusMessage>
    )
  }
  return (
    <>
      <h2>Price complaints</h2>
      <p className="muted small">
        {data.approved_last_90_days} upheld in the last 90 days. 1 = warning, 2 = ₹500 fine, 3 = 7-day suspension, 4 or more = block.
      </p>
      {data.complaints.length === 0 ? (
        <StatusMessage type="success" title="No complaints">Keep your Kadai prices up to date to keep it that way.</StatusMessage>
      ) : (
        <ul className="order-list">
          {data.complaints.map((c) => (
            <li key={c.complaint_id} className="card order-row">
              <div>
                <p><strong>{c.product_name || 'Removed product'}</strong>: customer paid {rupees(c.claimed_price)}, Kadai showed {rupees(c.app_price_at_time)}</p>
                {c.ai_note && <p className="muted small">{c.ai_note}</p>}
                <p className="muted small">{dateTime(c.created_at)}</p>
              </div>
              <span className={`tag tag-complaint-${c.status}`}>{c.status}</span>
            </li>
          ))}
        </ul>
      )}

      <h2>Penalties</h2>
      {data.penalties.length === 0 ? (
        <p className="muted">None.</p>
      ) : (
        <ul className="order-list">
          {data.penalties.map((p) => (
            <li key={p.penalty_id} className="card order-row">
              <div>
                <p><strong>{words(p.type)}</strong>{p.fine_amount && ` · ${rupees(p.fine_amount)} from wallet`}</p>
                <p className="muted small">{dateTime(p.applied_at)}{p.complaint_id && ` · for complaint #${p.complaint_id}`}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export default function ShopHome() {
  const { loading, error, stores, store, select, reload } = useShopStores()
  const [mode, setMode] = useState('view') // view | edit | new

  if (loading) return <div className="page"><StatusMessage type="loading" title="Loading your shop…" /></div>
  if (error) {
    return (
      <div className="page narrow">
        <StatusMessage type="error" title="Couldn't load your shop" action={<button type="button" className="button" onClick={reload}>Try again</button>}>
          {error.message}
        </StatusMessage>
      </div>
    )
  }

  async function create(data) {
    const created = await createStore(data)
    select(created.store_id)
    setMode('view')
    reload()
  }

  async function save(data) {
    await updateStore(store.store_id, data)
    setMode('view')
    reload()
  }

  if (!store || mode === 'new') {
    return (
      <div className="page narrow">
        <h1>{store ? 'Add another shop' : 'Register your shop'}</h1>
        <p className="muted">Customers nearby will find you in search once you add products.</p>
        <StoreForm submitLabel="Register shop" onSubmit={create} onCancel={store ? () => setMode('view') : undefined} />
      </div>
    )
  }

  if (mode === 'edit') {
    return (
      <div className="page narrow">
        <h1>Edit {store.name}</h1>
        <StoreForm initial={store} submitLabel="Save changes" onSubmit={save} onCancel={() => setMode('view')} />
      </div>
    )
  }

  return (
    <div className="page narrow">
      <div className="section-head">
        <h1>{store.name} <OpenTag isOpen={store.is_open} /></h1>
        <StoreSwitcher stores={stores} store={store} onSelect={select} />
      </div>
      <StatusBanner store={store} />

      <section className="card stat-grid">
        <div><span className="muted small">Status</span><strong className="capitalize">{store.status}</strong></div>
        <div><span className="muted small">Wallet</span><strong className={Number(store.wallet_balance) < 0 ? 'negative' : ''}>{rupees(store.wallet_balance)}</strong></div>
        <div><span className="muted small">Hours</span><strong>{clock(store.open_time)} – {clock(store.close_time)}</strong></div>
      </section>
      <p className="muted">{store.address} · 📞 {store.phone}</p>

      <div className="button-row">
        <Link to="/shop/products" className="button primary">Products</Link>
        <Link to="/shop/orders" className="button primary">Orders</Link>
        <button type="button" className="button" onClick={() => setMode('edit')}>Edit details</button>
        <button type="button" className="button" onClick={() => setMode('new')}>Add another shop</button>
      </div>

      <TrustSection storeId={store.store_id} />
    </div>
  )
}
