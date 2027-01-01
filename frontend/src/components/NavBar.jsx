import { Bell } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { getUnreadCount, NOTIFICATIONS_READ } from '../api'
import Logo from './Logo'
import { useAuth } from '../context/AuthContext'
import { useBasket } from '../context/BasketContext'

// Links each role sees.
const ROLE_LINKS = {
  customer: [['/basket', 'Basket'], ['/orders', 'Orders']],
  shopkeeper: [['/shop', 'My shop', true], ['/shop/products', 'Products'], ['/shop/orders', 'Orders']],
  admin: [['/admin', 'Complaints', true], ['/admin/stores', 'Stores']],
  delivery: [['/delivery', 'Deliveries']],
}

const BELL_MS = 60000

// Bell with the unread count: refreshed on every page change, every minute, and when all are read.
function NotificationBell() {
  const [unread, setUnread] = useState(0)
  const { pathname } = useLocation()
  useEffect(() => {
    let cancelled = false
    const load = () =>
      getUnreadCount()
        .then((count) => !cancelled && setUnread(count))
        .catch(() => {}) // the bell is a nice-to-have; stay quiet on errors
    load()
    const timer = setInterval(() => !document.hidden && load(), BELL_MS)
    window.addEventListener(NOTIFICATIONS_READ, load)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener(NOTIFICATIONS_READ, load)
    }
  }, [pathname])

  return (
    <NavLink to="/notifications" className="nav-link" aria-label={`Notifications, ${unread} unread`}>
      <Bell size={19} aria-hidden="true" />{unread > 0 && <span className="badge">{unread}</span>}
    </NavLink>
  )
}

export default function NavBar() {
  const { session, profile, signOut } = useAuth()
  const { items } = useBasket()
  const navigate = useNavigate()
  const links = ROLE_LINKS[profile?.role] || [['/basket', 'Basket']]

  async function logOut() {
    navigate('/') // first, or a private page sends them to the login page
    await signOut()
  }

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="brand">
          <Logo /> Kadai
        </Link>
        <nav className="nav-links">
          <NavLink to="/insights" className="nav-link">Insights</NavLink>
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
