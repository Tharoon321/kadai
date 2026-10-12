import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { fileComplaint, getStore, getStoreProducts, myComplaints } from '../api'
import StatusMessage from '../components/StatusMessage'
import { dateTime, rupees } from '../format'
import { useApi } from '../useApi'

export default function ReportPrice() {
  const { productId } = useParams()
  const [params] = useSearchParams()
  const storeId = params.get('store')

  const shop = useApi(
    () => (storeId ? Promise.all([getStore(storeId), getStoreProducts(storeId)]) : Promise.reject(new Error('missing store'))),
    [storeId],
  )
  const reports = useApi(myComplaints, [])

  const [claimed, setClaimed] = useState('')
  const [photoUrl, setPhotoUrl] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [sent, setSent] = useState(null)

  if (!storeId) {
    return (
      <div className="page narrow">
        <StatusMessage type="error" title="Open this from a product" action={<Link to="/" className="button">Search products</Link>}>
          Tap “Report price” next to a product in search results or on a shop page.
        </StatusMessage>
      </div>
    )
  }
  if (shop.loading) return <div className="page narrow"><StatusMessage type="loading" title="Loading the product…" /></div>
  if (shop.error) {
    return (
      <div className="page narrow">
        <StatusMessage type="error" title="Couldn't load this product" action={<button type="button" className="button" onClick={shop.retry}>Try again</button>}>
          {shop.error.message}
        </StatusMessage>
      </div>
    )
  }

  const [store, products] = shop.data
  const product = products.find((p) => p.product_id === Number(productId))
  if (!product) {
    return (
      <div className="page narrow">
        <StatusMessage type="error" title="This product isn't listed at this shop any more" action={<Link to={`/store/${store.store_id}`} className="button">Back to the shop</Link>} />
      </div>
    )
  }

  const sameAsListed = claimed !== '' && Number(claimed) === Number(product.price)

  async function submit(event) {
    event.preventDefault()
    setSending(true)
    setSendError('')
    try {
      setSent(await fileComplaint({ productId: product.product_id, claimedPrice: claimed, photoUrl: photoUrl.trim() }))
      reports.retry()
    } catch (err) {
      setSendError(err.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="page narrow">
      <h1>Report a wrong price</h1>

      <section className="card">
        <p className="result-name">{product.name_raw} <span className="muted">· {product.unit}</span></p>
        <p className="muted">
          at <Link to={`/store/${store.store_id}`}>{store.name}</Link> · Kadai shows <strong>{rupees(product.price)}</strong>
        </p>
      </section>

      {sent ? (
        <StatusMessage type="success" title="Thanks! Your report was sent to Kadai's admins." action={<Link to={`/store/${store.store_id}`} className="button">Back to the shop</Link>}>
          <p>{sent.ai_note}</p>
          <p className="muted small">You'll get a notification when an admin decides.</p>
        </StatusMessage>
      ) : (
        <form className="card form" onSubmit={submit}>
          <label>
            What did the shop charge you? (₹)
            <input
              type="number"
              inputMode="decimal"
              min="0.01"
              max="1000000"
              step="0.01"
              required
              value={claimed}
              onChange={(e) => setClaimed(e.target.value)}
            />
          </label>
          {sameAsListed && <p className="warning">That's the same as Kadai's price, so there's nothing to report.</p>}
          <label>
            Photo of the bill or price tag (link, optional)
            <input type="url" placeholder="https://…" value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} pattern="https://.*" maxLength={500} />
          </label>
          {sendError && <StatusMessage type="error" title="Report not sent">{sendError}</StatusMessage>}
          <button type="submit" className="button primary wide" disabled={sending || !claimed || sameAsListed}>
            {sending ? 'Sending…' : 'Send report'}
          </button>
        </form>
      )}

      {reports.data && reports.data.length > 0 && (
        <section>
          <h2>Your reports</h2>
          <ul className="order-list">
            {reports.data.map((r) => (
              <li key={r.complaint_id} className="card order-row">
                <div>
                  <p>{r.ai_note || `Charged ${rupees(r.claimed_price)}, listed ${rupees(r.app_price_at_time)}`}</p>
                  <p className="muted small">{dateTime(r.created_at)}</p>
                </div>
                <span className={`tag tag-complaint-${r.status}`}>{r.status}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
