import { Link, Route, Routes } from 'react-router-dom'
import NavBar from './components/NavBar'
import RequireLogin from './components/RequireLogin'
import StatusMessage from './components/StatusMessage'
import AdminComplaints from './pages/admin/AdminComplaints'
import AdminStores from './pages/admin/AdminStores'
import Basket from './pages/Basket'
import DeliveryHome from './pages/delivery/DeliveryHome'
import Home from './pages/Home'
import Login from './pages/Login'
import MyOrders from './pages/MyOrders'
import Notifications from './pages/Notifications'
import OrderStatus from './pages/OrderStatus'
import ReportPrice from './pages/ReportPrice'
import SearchResults from './pages/SearchResults'
import ShopHome from './pages/shop/ShopHome'
import ShopOrders from './pages/shop/ShopOrders'
import ShopProducts from './pages/shop/ShopProducts'
import Signup from './pages/Signup'
import StoreDetail from './pages/StoreDetail'

function NotFound() {
  return (
    <div className="page narrow">
      <StatusMessage type="empty" title="Page not found" action={<Link to="/" className="button">Go home</Link>} />
    </div>
  )
}

// Wrap a page so only the given roles can open it.
const only = (roles, page) => <RequireLogin roles={roles}>{page}</RequireLogin>

export default function App() {
  return (
    <>
      <NavBar />
      <main>
        <Routes>
          {/* anyone */}
          <Route path="/" element={<Home />} />
          <Route path="/search" element={<SearchResults />} />
          <Route path="/store/:storeId" element={<StoreDetail />} />
          <Route path="/basket" element={<Basket />} />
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
      </main>
    </>
  )
}
