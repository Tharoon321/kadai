import { lazy, Suspense } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import ErrorBoundary from './components/ErrorBoundary'
import NavBar from './components/NavBar'
import RequireLogin from './components/RequireLogin'
import StatusMessage from './components/StatusMessage'
import Home from './pages/Home'

// Every page but Home loads when it is first opened, so the site starts fast.
const AdminComplaints = lazy(() => import('./pages/admin/AdminComplaints'))
const AdminStores = lazy(() => import('./pages/admin/AdminStores'))
const Basket = lazy(() => import('./pages/Basket'))
const DeliveryHome = lazy(() => import('./pages/delivery/DeliveryHome'))
const Insights = lazy(() => import('./pages/Insights'))
const Login = lazy(() => import('./pages/Login'))
const MyOrders = lazy(() => import('./pages/MyOrders'))
const Notifications = lazy(() => import('./pages/Notifications'))
const OrderStatus = lazy(() => import('./pages/OrderStatus'))
const ReportPrice = lazy(() => import('./pages/ReportPrice'))
const SearchResults = lazy(() => import('./pages/SearchResults'))
const ShopHome = lazy(() => import('./pages/shop/ShopHome'))
const ShopOrders = lazy(() => import('./pages/shop/ShopOrders'))
const ShopProducts = lazy(() => import('./pages/shop/ShopProducts'))
const Signup = lazy(() => import('./pages/Signup'))
const StoreDetail = lazy(() => import('./pages/StoreDetail'))

function NotFound() {
  return (
    <div className="page narrow">
      <h1 className="visually-hidden">Page not found</h1>
      <StatusMessage type="empty" title="Page not found" action={<Link to="/" className="button">Go home</Link>} />
    </div>
  )
}

const crashed = (
  <div className="page narrow">
    <StatusMessage
      type="error"
      title="Something went wrong on this page"
      action={<button type="button" className="button" onClick={() => window.location.reload()}>Reload</button>}
    >
      Reload it, or choose another page above.
    </StatusMessage>
  </div>
)

// Wrap a page so only the given roles can open it.
const only = (roles, page) => <RequireLogin roles={roles}>{page}</RequireLogin>

export default function App() {
  const { pathname } = useLocation()
  return (
    <>
      <NavBar />
      <main>
        <ErrorBoundary fallback={crashed} resetKey={pathname}>
          <Suspense fallback={<div className="page"><StatusMessage type="loading" title="Opening the page…" /></div>}>
            <Routes>
              {/* anyone */}
              <Route path="/" element={<Home />} />
              <Route path="/search" element={<SearchResults />} />
              <Route path="/store/:storeId" element={<StoreDetail />} />
              <Route path="/basket" element={<Basket />} />
              <Route path="/insights" element={<Insights />} />
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/notifications" element={<RequireLogin><Notifications /></RequireLogin>} />

              {/* customers */}
              <Route path="/orders" element={only(['customer'], <MyOrders />)} />
              <Route path="/orders/:orderId" element={only(['customer'], <OrderStatus />)} />
              <Route path="/report/:productId" element={only(['customer'], <ReportPrice />)} />

              {/* shopkeepers */}
              <Route path="/shop" element={only(['shopkeeper'], <ShopHome />)} />
              <Route path="/shop/products" element={only(['shopkeeper'], <ShopProducts />)} />
              <Route path="/shop/orders" element={only(['shopkeeper'], <ShopOrders />)} />

              {/* admins */}
              <Route path="/admin" element={only(['admin'], <AdminComplaints />)} />
              <Route path="/admin/stores" element={only(['admin'], <AdminStores />)} />

              {/* delivery partners */}
              <Route path="/delivery" element={only(['delivery'], <DeliveryHome />)} />

              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
    </>
  )
}
