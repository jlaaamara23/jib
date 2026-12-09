import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import Home from './pages/Home'
import StorePage from './pages/StorePage'
import ProductPage from './pages/ProductPage'
import Login from './pages/Login'
import Register from './pages/Register'
import VerifyEmail from './pages/VerifyEmail'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import Cart from './pages/Cart'
import MyOrders from './pages/MyOrders'
import AddProduct from './pages/AddProduct'
import ManageProducts from './pages/ManageProducts'
import CreateStore from './pages/CreateStore'
import OrdersAdmin from './pages/OrdersAdmin'
import Wishlist from './pages/Wishlist'
import ProductRequest from './pages/ProductRequest'

function Protected({ children, requireAuth = true, requireManager = false, requireAdmin = false, requireStaff = false }) {
  const { isAuthenticated, user, loading } = useAuth()

  if (loading) {
    return <div className="page-loading">Loading…</div>
  }

  if (requireAuth && !isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  if (requireAdmin && (user?.role ?? '') !== 'ADMIN') {
    return <Navigate to="/" replace />
  }

  if (requireStaff && !['ADMIN', 'STAFF'].includes(user?.role ?? '')) {
    return <Navigate to="/" replace />
  }

  if (requireManager) {
    const role = user?.role ?? ''
    if (role !== 'ADMIN' && role !== 'OWNER') {
      return <Navigate to="/" replace />
    }
  }

  return children
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="store/:slug" element={<StorePage />} />
        <Route path="product/:productId" element={<ProductPage />} />
        <Route path="login" element={<Login />} />
        <Route path="register" element={<Register />} />
        <Route path="verify-email" element={<VerifyEmail />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="reset-password" element={<ResetPassword />} />
        <Route path="cart" element={<Protected><Cart /></Protected>} />
        <Route path="wishlist" element={<Wishlist />} />
        <Route path="request" element={<ProductRequest />} />
        <Route path="orders" element={<Protected><MyOrders /></Protected>} />
        <Route path="add-product" element={<Protected requireManager><AddProduct /></Protected>} />
        <Route path="manage" element={<Protected requireAdmin><ManageProducts /></Protected>} />
        <Route path="admin/orders" element={<Protected requireStaff><OrdersAdmin /></Protected>} />
        <Route path="create-store" element={<Protected requireManager><CreateStore /></Protected>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
