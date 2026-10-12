import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useBasket } from '../context/BasketContext'

export default function NavBar() {
  const { session, profile, signOut } = useAuth()
  const { items } = useBasket()
  const navigate = useNavigate()

  async function logOut() {
    await signOut()
    navigate('/')
  }

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="brand">
          <span aria-hidden="true">🛒</span> Kadai
        </Link>
        <nav className="nav-links">
          <NavLink to="/basket" className="nav-link">
            Basket{items.length > 0 && <span className="badge">{items.length}</span>}
          </NavLink>
          {session && <NavLink to="/orders" className="nav-link">Orders</NavLink>}
          {session ? (
            <button type="button" className="nav-link link-button" onClick={logOut} title={profile?.full_name}>
              Log out
            </button>
          ) : (
            <NavLink to="/login" className="nav-link">Log in</NavLink>
          )}
        </nav>
      </div>
    </header>
  )
}
