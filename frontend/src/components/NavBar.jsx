import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { getNotifications } from '../api'
import { useAuth } from '../context/AuthContext'
import { useBasket } from '../context/BasketContext'

// Links each role sees.
const ROLE_LINKS = {
  customer: [['/basket', 'Basket'], ['/orders', 'Orders']],
  shopkeeper: [['/shop', 'My shop', true], ['/shop/products', 'Products'], ['/shop/orders', 'Orders']],
  admin: [['/admin', 'Complaints', true], ['/admin/stores', 'Stores']],
  delivery: [['/delivery', 'Deliveries']],
}

// Bell with the unread count, refreshed when the page changes.
function NotificationBell() {
  const [unread, setUnread] = useState(0)
  const { pathname } = useLocation()
  useEffect(() => {
    let cancelled = false
    getNotifications()
      .then((data) => !cancelled && setUnread(data.unread))
      .catch(() => {}) // the bell is a nice-to-have; stay quiet on errors
    return () => {
      cancelled = true
    }
  }, [pathname])

  return (
    <NavLink to="/notifications" className="nav-link" aria-label={`Notifications, ${unread} unread`}>
      🔔{unread > 0 && <span className="badge">{unread}</span>}
    </NavLink>
  )
}

export default function NavBar() {
  const { session, profile, signOut } = useAuth()
  const { items } = useBasket()
  const navigate = useNavigate()
  const links = ROLE_LINKS[profile?.role] || [['/basket', 'Basket']]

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
          {links.map(([to, label, end]) => (
            <NavLink key={to} to={to} end={end} className="nav-link">
              {label}
              {to === '/basket' && items.length > 0 && <span className="badge">{items.length}</span>}
            </NavLink>
          ))}
          {session && <NotificationBell />}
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
