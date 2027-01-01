import { ChartColumn, Flag, Package, ShoppingBasket } from 'lucide-react'
import { Link } from 'react-router-dom'
import LocationBar from '../components/LocationBar'
import SearchBox from '../components/SearchBox'
import { useBasket } from '../context/BasketContext'

const SUGGESTIONS = ['tomato', 'thakkali', 'paal', 'paracetamol', 'notebook', 'aa battery']

export default function Home() {
  const { items } = useBasket()

  return (
    <div className="page">
      <section className="hero">
        <h1>Find it at a shop near you</h1>
        <p className="lead">
          Search in English, Tamil or Tanglish. Compare prices at nearby kadais and order for pickup or delivery.
        </p>
        <SearchBox autoFocus />
        <LocationBar />
        <div className="chips">
          <span className="muted">Try:</span>
          {SUGGESTIONS.map((word) => (
            <Link key={word} className="chip" to={`/search?q=${encodeURIComponent(word)}`}>{word}</Link>
          ))}
        </div>
      </section>

      <section className="features">
        <Link to="/insights" className="card feature">
          <ChartColumn className="feature-icon" size={26} aria-hidden="true" />
          <strong>See the market in 3D</strong>
          <span className="muted">Every shop around campus, and who has the best prices.</span>
        </Link>
        <Link to="/basket" className="card feature">
          <ShoppingBasket className="feature-icon" size={26} aria-hidden="true" />
          <strong>Compare a whole basket</strong>
          <span className="muted">
            {items.length ? `${items.length} item${items.length > 1 ? 's' : ''} in your basket` : 'Add items from search, then see the best way to buy them from shops and online apps.'}
          </span>
        </Link>
        <Link to="/orders" className="card feature">
          <Package className="feature-icon" size={26} aria-hidden="true" />
          <strong>Track your orders</strong>
          <span className="muted">Live status for pickup and delivery.</span>
        </Link>
        <div className="card feature">
          <Flag className="feature-icon" size={26} aria-hidden="true" />
          <strong>Report a wrong price</strong>
          <span className="muted">Charged more than Kadai showed? Tap “Report price” on any product.</span>
        </div>
      </section>
    </div>
  )
}
