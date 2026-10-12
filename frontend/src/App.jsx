import { Link, Route, Routes } from 'react-router-dom'
import NavBar from './components/NavBar'
import RequireLogin from './components/RequireLogin'
import StatusMessage from './components/StatusMessage'
import Basket from './pages/Basket'
import Home from './pages/Home'
import Login from './pages/Login'
import MyOrders from './pages/MyOrders'
import OrderStatus from './pages/OrderStatus'
import ReportPrice from './pages/ReportPrice'
import SearchResults from './pages/SearchResults'
import Signup from './pages/Signup'
import StoreDetail from './pages/StoreDetail'

function NotFound() {
  return (
    <div className="page narrow">
      <StatusMessage type="empty" title="Page not found" action={<Link to="/" className="button">Go home</Link>} />
    </div>
  )
}

export default function App() {
  return (
    <>
      <NavBar />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/search" element={<SearchResults />} />
          <Route path="/store/:storeId" element={<StoreDetail />} />
          <Route path="/basket" element={<Basket />} />
          <Route path="/orders" element={<RequireLogin><MyOrders /></RequireLogin>} />
          <Route path="/orders/:orderId" element={<RequireLogin><OrderStatus /></RequireLogin>} />
          <Route path="/report/:productId" element={<RequireLogin><ReportPrice /></RequireLogin>} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </>
  )
}
