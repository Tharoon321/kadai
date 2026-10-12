import { useState } from 'react'
import { Link } from 'react-router-dom'
import { addProduct, deleteProduct, getStoreProducts, parseListing, updateProduct } from '../../api'
import StatusMessage from '../../components/StatusMessage'
import { useApi } from '../../useApi'
import StoreSwitcher from './StoreSwitcher'
import { useShopStores } from './useShopStores'

const UNITS = ['kg', 'g', 'l', 'ml', 'pc', 'pack', 'strip', 'dozen', 'm']

// "5 kg" -> { amount: "5", type: "kg" }
function splitUnit(unit) {
  const [amount, type] = (unit || '').split(' ')
  return { amount: amount || '1', type: UNITS.includes(type) ? type : 'pc' }
}

// Step 1: one text box the AI reads. Step 2: check the fields and save.
function QuickAdd({ storeId, onAdded }) {
  const [text, setText] = useState('')
  const [reading, setReading] = useState(false)
  const [draft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function read(event) {
    event.preventDefault()
    setReading(true)
    setError('')
    try {
      const parsed = await parseListing(text.trim())
      const unit = splitUnit(parsed.unit)
      setDraft({
        name: parsed.name || '',
        amount: unit.amount,
        type: unit.type,
        price: parsed.price ?? '',
        quantity: parsed.quantity ?? '',
        source: parsed.source,
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setReading(false)
    }
  }

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await addProduct(storeId, {
        name_raw: draft.name.trim(),
        unit: `${Number(draft.amount)} ${draft.type}`,
        price: draft.price,
        quantity: Number(draft.quantity),
      })
      setDraft(null)
      setText('')
      onAdded()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const set = (field) => (event) => setDraft({ ...draft, [field]: event.target.value })

  return (
    <section className="card">
      <h2 className="first">Add a product</h2>
      <form className="add-item" onSubmit={read}>
        <label htmlFor="listing" className="visually-hidden">Describe the product</label>
        <input
          id="listing"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type it like you'd say it: ponni rice 5kg 280rs 10 bags"
          maxLength={300}
        />
        <button type="submit" className="button" disabled={!text.trim() || reading}>{reading ? 'Reading…' : 'Read'}</button>
      </form>

      {draft && (
        <form className="form" onSubmit={save}>
          <p className="muted small">
            {draft.source === 'ai' ? 'Filled in by AI.' : 'Read without AI.'} Check every field before saving.
          </p>
          <label>
            Product name
            <input required maxLength={100} value={draft.name} onChange={set('name')} />
          </label>
          <div className="two-cols">
            <label>
              Pack size
              <span className="unit-input">
                <input type="number" inputMode="decimal" min="0.01" step="any" required value={draft.amount} onChange={set('amount')} />
                <select value={draft.type} onChange={set('type')} aria-label="Unit">
                  {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </span>
            </label>
            <label>
              Price (₹ per pack)
              <input type="number" inputMode="decimal" min="0.01" step="0.01" required value={draft.price} onChange={set('price')} />
            </label>
          </div>
          <label>
            Packs in stock
            <input type="number" inputMode="numeric" min="0" step="1" required value={draft.quantity} onChange={set('quantity')} />
          </label>
          {error && <StatusMessage type="error" title="Not saved">{error}</StatusMessage>}
          <div className="actions-row two">
            <button type="button" className="button" onClick={() => setDraft(null)}>Discard</button>
            <button type="submit" className="button primary" disabled={saving}>{saving ? 'Saving…' : 'Save product'}</button>
          </div>
        </form>
      )}
      {!draft && error && <StatusMessage type="error">{error}</StatusMessage>}
    </section>
  )
}

// One product with editable price and stock.
function ProductRow({ product, onChanged }) {
  const [price, setPrice] = useState(String(product.price))
  const [quantity, setQuantity] = useState(String(product.quantity))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const changes = {}
  if (Number(price) !== Number(product.price)) changes.price = price
  if (Number(quantity) !== Number(product.quantity)) changes.quantity = Number(quantity)
  const dirty = Object.keys(changes).length > 0

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
      onChanged()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="card product-edit">
      <div className="result-main">
        <p className="result-name">{product.name_raw} <span className="muted">· {product.unit}</span></p>
        <p className="muted small">Search name: {product.name_normalized}{product.quantity === 0 && ' · out of stock'}</p>
      </div>
      <div className="edit-fields">
        <label>
          ₹
          <input type="number" min="0.01" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} aria-label={`Price of ${product.name_raw}`} />
        </label>
        <label>
          Stock
          <input type="number" min="0" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} aria-label={`Stock of ${product.name_raw}`} />
        </label>
        <button type="button" className="button small primary" disabled={!dirty || busy || !price || quantity === ''} onClick={() => run(() => updateProduct(product.product_id, changes))}>
          Save
        </button>
        <button
          type="button"
          className="link-button danger small"
          disabled={busy}
          onClick={() => window.confirm(`Remove ${product.name_raw}?`) && run(() => deleteProduct(product.product_id))}
        >
          Remove
        </button>
      </div>
      {error && <p className="warning full">{error}</p>}
    </li>
  )
}

export default function ShopProducts() {
  const { loading, error, stores, store, select, reload } = useShopStores()
  const products = useApi(() => (store ? getStoreProducts(store.store_id) : Promise.resolve([])), [store?.store_id])
  const [filter, setFilter] = useState('')

  if (loading) return <div className="page"><StatusMessage type="loading" title="Loading your shop…" /></div>
  if (error) {
    return <div className="page narrow"><StatusMessage type="error" title="Couldn't load your shop" action={<button type="button" className="button" onClick={reload}>Try again</button>}>{error.message}</StatusMessage></div>
  }
  if (!store) {
    return <div className="page narrow"><StatusMessage type="empty" title="Register your shop first" action={<Link to="/shop" className="button primary">Register shop</Link>} /></div>
  }
  if (!store.is_visible) {
    // The public product list hides suspended and blocked shops, so explain instead.
    return (
      <div className="page narrow">
        <StatusMessage type="error" title={`${store.name} is ${store.status}`} action={<Link to="/shop" className="button">See details</Link>}>
          Products can't be managed while the shop is hidden from Kadai.
        </StatusMessage>
      </div>
    )
  }

  const list = products.data || []
  const term = filter.trim().toLowerCase()
  const shown = list.filter((p) => p.name_raw.toLowerCase().includes(term) || p.name_normalized.includes(term))

  return (
    <div className="page narrow">
      <div className="section-head">
        <h1>Products</h1>
        <StoreSwitcher stores={stores} store={store} onSelect={select} />
      </div>
      <QuickAdd storeId={store.store_id} onAdded={products.retry} />

      <div className="section-head">
        <h2>{store.name} sells {list.length} product{list.length === 1 ? '' : 's'}</h2>
        {list.length > 5 && <input type="search" className="filter" placeholder="Filter…" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter products" />}
      </div>
      {products.loading && !products.data && <StatusMessage type="loading" title="Loading products…" />}
      {products.error && <StatusMessage type="error" title="Couldn't load products" action={<button type="button" className="button" onClick={products.retry}>Try again</button>}>{products.error.message}</StatusMessage>}
      {products.data && list.length === 0 && <StatusMessage type="empty" title="No products yet">Add your first product above.</StatusMessage>}
      <ul className="product-list">
        {shown.map((p) => (
          // key includes price and stock so the inputs reset after a save
          <ProductRow key={`${p.product_id}-${p.price}-${p.quantity}`} product={p} onChanged={products.retry} />
        ))}
      </ul>
    </div>
  )
}
