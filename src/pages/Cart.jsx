import { Link } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { useCart } from '../context/CartContext'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { createOrder, createPaymentIntent, confirmPayment, getProfile } from '../api/api'
import { loadStripe } from '@stripe/stripe-js'
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js'
import './Cart.css'
import { productName } from '../utils/productName'

// A real publishable key only: the example value from .env.example must not switch card payment on.
const stripeKey = (import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '').trim()
const stripePk = /^pk_(live|test)_[A-Za-z0-9]{20,}$/.test(stripeKey) ? stripeKey : ''
const stripePromise = stripePk ? loadStripe(stripePk) : null

function CheckoutForm({ clientSecret, orderIds, totalPrice, onSuccess, onError, t }) {
  const stripe = useStripe()
  const elements = useElements()
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!stripe || !elements) return
    setLoading(true)
    onError('')
    try {
      const card = elements.getElement(CardElement)
      const { error, paymentIntent } = await stripe.confirmCardPayment(clientSecret, {
        payment_method: { card },
      })
      if (error) {
        onError(error.message || 'Payment failed')
        setLoading(false)
        return
      }
      if (paymentIntent?.status === 'succeeded') {
        await confirmPayment(paymentIntent.id, orderIds)
        onSuccess()
      } else {
        onError('Payment did not complete')
      }
    } catch (err) {
      onError(err.message || 'Payment failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="payment-form">
      <div className="payment-card-wrapper">
        <CardElement
          options={{
            style: {
              base: {
                fontSize: '16px',
                color: '#fafafa',
                '::placeholder': { color: '#a1a1aa' },
              },
              invalid: { color: '#f87171' },
            },
          }}
        />
      </div>
      <button type="submit" className="btn btn-primary btn-pay" disabled={!stripe || loading}>
        {loading ? t('cart.processing') : `${t('cart.pay')} ₪${Number(totalPrice).toFixed(2)}`}
      </button>
    </form>
  )
}

export default function Cart() {
  const { t, lang } = useLanguage()
  const { items, totalPrice, updateQuantity, removeFromCart, clearCart } = useCart()
  const { user } = useAuth()
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [orderIds, setOrderIds] = useState(null)
  const [clientSecret, setClientSecret] = useState(null)
  const [paymentDone, setPaymentDone] = useState(false)
  const [paidWithCard, setPaidWithCard] = useState(false)
  const [phoneInput, setPhoneInput] = useState('')
  // Delivery details, remembered on this device for the next order.
  const [address, setAddress] = useState(() => {
    try { return { name: '', city: '', address: '', notes: '', ...JSON.parse(localStorage.getItem('jibi-address') || '{}') } } catch { return { name: '', city: '', address: '', notes: '' } }
  })
  const setAddressField = (k) => (e) => {
    const next = { ...address, [k]: e.target.value }
    setAddress(next)
    try { localStorage.setItem('jibi-address', JSON.stringify(next)) } catch { /* private mode */ }
  }
  const hasAddress = Boolean(address.name.trim() && address.city.trim() && address.address.trim())

  const MIN_ORDER = 80
  // Delivery is 50 ₪ per checkout, free from 500 ₪ (the backend accepts only these values).
  const SHIPPING_FEE = 50
  const FREE_SHIPPING_FROM = 500
  const shippingFee = totalPrice >= FREE_SHIPPING_FROM ? 0 : SHIPPING_FEE
  const grandTotal = totalPrice + shippingFee

  const byStore = items.reduce((acc, item) => {
    const key = item.storeId
    if (!acc[key]) acc[key] = { storeName: item.storeName || `Store ${key}`, items: [] }
    acc[key].items.push(item)
    return acc
  }, {})

  const storeTotals = Object.fromEntries(
    Object.entries(byStore).map(([sid, { items: storeItems }]) => [
      sid,
      storeItems.reduce((sum, i) => sum + Number(i.price) * i.quantity, 0),
    ])
  )
  const storesBelowMin = Object.entries(storeTotals).filter(([, total]) => total < MIN_ORDER)
  const canCheckout = storesBelowMin.length === 0

  useEffect(() => {
    if (!user?.email) return
    getProfile()
      .then(setProfile)
      .catch(() => setProfile({ email: user.email, phone: user.phone || '' }))
  }, [user?.email, user?.phone])

  useEffect(() => {
    setPhoneInput(profile?.phone || user?.phone || '')
  }, [profile?.phone, user?.phone])

  const normalizedPhone = (phoneInput || '').trim()
  const normalizedPhoneDigits = normalizedPhone.replace(/[^\d+]/g, '')
  const hasValidPhone = /^\+?\d{9,15}$/.test(normalizedPhoneDigits)

  const ensurePhoneBeforeOrder = () => {
    if (!hasValidPhone) {
      setError('Please enter a valid phone number (9-15 digits) before placing the order.')
      return false
    }
    if (!hasAddress) {
      setError(t('cart.addressRequired'))
      return false
    }
    return true
  }
  const shipping = () => ({ name: address.name.trim(), phone: normalizedPhoneDigits, city: address.city.trim(), address: address.address.trim(), notes: address.notes.trim() || undefined })

  const placeOrdersOnly = async () => {
    if (Object.keys(byStore).length === 0) return
    if (!ensurePhoneBeforeOrder()) return
    setError('')
    setLoading(true)
    try {
      const storeIds = Object.keys(byStore)
      for (const [n, sid] of storeIds.entries()) {
        const storeItems = byStore[sid].items
        const itemsPayload = storeItems.map((i) => ({ productId: i.id, quantity: i.quantity, size: i.size || undefined, color: i.color || undefined, customerSize: i.customerSize || undefined }))
        await createOrder(Number(sid), itemsPayload, n === 0 ? shippingFee : undefined, shipping())
      }
      clearCart()
      setPaymentDone(true)
    } catch (err) {
      setError(err.message || 'Checkout failed')
    } finally {
      setLoading(false)
    }
  }

  const handleProceedToPayment = async () => {
    if (Object.keys(byStore).length === 0) return
    if (!ensurePhoneBeforeOrder()) return
    setError('')
    setLoading(true)
    try {
      const storeIds = Object.keys(byStore)
      const ids = []
      for (const [n, sid] of storeIds.entries()) {
        const storeItems = byStore[sid].items
        const itemsPayload = storeItems.map((i) => ({ productId: i.id, quantity: i.quantity, size: i.size || undefined, color: i.color || undefined, customerSize: i.customerSize || undefined }))
        const res = await createOrder(Number(sid), itemsPayload, n === 0 ? shippingFee : undefined, shipping())
        ids.push(res.id)
      }
      setOrderIds(ids)
      const { clientSecret: secret } = await createPaymentIntent(grandTotal, 'ils')
      setClientSecret(secret)
    } catch (err) {
      setError(err.message || 'Checkout failed')
    } finally {
      setLoading(false)
    }
  }

  const handlePaymentSuccess = () => {
    clearCart()
    setPaidWithCard(true)
    setPaymentDone(true)
    setClientSecret(null)
    setOrderIds(null)
  }

  if (items.length === 0 && !paymentDone) {
    return (
      <div className="cart-page">
        <h1>{t('cart.cart')}</h1>
        <p className="empty">{t('cart.empty')}</p>
        <Link to="/" className="btn btn-primary">{t('cart.browseStores')}</Link>
      </div>
    )
  }

  if (paymentDone) {
    return (
      <div className="cart-page">
        <h1>{t('cart.ordersPlaced')}</h1>
        <p className="success">
          {paidWithCard ? t('cart.paymentSuccess') : t('cart.ordersPlacedNoPayment')}
        </p>
        <Link to="/orders" className="btn btn-primary">{t('cart.viewOrders')}</Link>
      </div>
    )
  }

  if (clientSecret && orderIds?.length) {
    return (
      <div className="cart-page">
        <h1>{t('cart.payWithCard')}</h1>
        <p className="cart-total">{t('cart.total')}: ₪{grandTotal.toFixed(2)}</p>
        {error && <div className="cart-error">{error}</div>}
        {stripePromise ? (
          <StripeWrapper clientSecret={clientSecret} orderIds={orderIds} totalPrice={grandTotal} onSuccess={handlePaymentSuccess} onError={setError} t={t} />
        ) : (
          <p className="empty">{t('cart.paymentNotConfigured')}</p>
        )}
      </div>
    )
  }

  return (
    <div className="cart-page">
      <h1>{t('cart.cart')}</h1>
      {error && <div className="cart-error">{error}</div>}

      <section className="cart-contact">
        <h2>1. {t('cart.verifyContact')}</h2>
        <p className="cart-contact-note">{t('cart.contactNote')}</p>
        <div className="cart-contact-fields">
          <div className="cart-contact-row">
            <span className="cart-contact-label">{t('cart.email')}</span>
            <span className="cart-contact-value">{profile?.email || user?.email || '—'}</span>
          </div>
          <div className="cart-contact-row">
            <span className="cart-contact-label">{t('cart.phone')}</span>
            {hasValidPhone ? (
              <span className="cart-contact-value">{normalizedPhoneDigits}</span>
            ) : (
              <input
                type="tel"
                className="cart-phone-input"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value)
                  if (error) setError('')
                }}
                placeholder="Enter phone number (9-15 digits)"
                autoComplete="tel"
              />
            )}
          </div>
          {!hasValidPhone && <p className="cart-contact-note">Please enter a valid phone number to continue checkout.</p>}
        </div>
      </section>

      <section className="cart-contact">
        <h2>{t('cart.deliveryTitle')}</h2>
        <div className="cart-address-fields">
          <input className="cart-phone-input" value={address.name} onChange={setAddressField('name')} placeholder={t('cart.fullName')} autoComplete="name" />
          <input className="cart-phone-input" value={address.city} onChange={setAddressField('city')} placeholder={t('cart.city')} autoComplete="address-level2" />
          <input className="cart-phone-input" value={address.address} onChange={setAddressField('address')} placeholder={t('cart.street')} autoComplete="street-address" />
          <input className="cart-phone-input" value={address.notes} onChange={setAddressField('notes')} placeholder={t('cart.deliveryNotes')} />
        </div>
        {!hasAddress && <p className="cart-contact-note">{t('cart.addressRequired')}</p>}
      </section>

      <div className="cart-stores">
        {Object.entries(byStore).map(([storeId, { storeName, items: storeItems }]) => (
          <div key={storeId} className="cart-store">
            <h2>{storeName}</h2>
            <ul className="cart-list">
              {storeItems.map((item) => (
                <li key={`${item.id}-${item.storeId}-${item.size || ''}-${item.color || ''}`} className="cart-item">
                  <div className="cart-item-info">
                    <span className="cart-item-name">{productName(item, lang)}{item.size ? ` (${item.size})` : ''}{item.color ? ` · ${item.color}` : ''}{item.customerSize ? ` · ${t('size.label')}: ${item.customerSize}` : ''}</span>
                    <span className="cart-item-price">₪{Number(item.price).toFixed(2)} × {item.quantity}</span>
                  </div>
                  <div className="cart-item-actions">
                    <button type="button" onClick={() => updateQuantity(item.id, item.storeId, -1, item.size, item.color, item.customerSize)} aria-label="-">−</button>
                    <span>{item.quantity}</span>
                    <button type="button" onClick={() => updateQuantity(item.id, item.storeId, 1, item.size, item.color, item.customerSize)} aria-label="+">+</button>
                    <button type="button" className="cart-remove" onClick={() => removeFromCart(item.id, item.storeId, item.size, item.color, item.customerSize)}>{t('cart.remove')}</button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="cart-footer">
        <p className="cart-subtotal">{t('cart.subtotal')}: ₪{totalPrice.toFixed(2)}</p>
        <p className="cart-subtotal">
          {t('cart.shipping')}: {shippingFee ? `₪${shippingFee.toFixed(2)}` : <b className="cart-free-shipping">{t('cart.freeShipping')}</b>}
        </p>
        {shippingFee > 0 && (
          <p className="cart-free-shipping-hint">
            {t('cart.addForFreeShipping').replace('{amount}', `₪${(FREE_SHIPPING_FROM - totalPrice).toFixed(2)}`)}
          </p>
        )}
        <p className="cart-total">{t('cart.total')}: ₪{grandTotal.toFixed(2)}</p>
        {storesBelowMin.length > 0 && (
          <p className="cart-minimum-hint">
            {t('cart.minimumOrder')} {t('cart.minimumOrderHint')}
            {storesBelowMin.map(([sid]) => (
              <span key={sid}> {byStore[sid]?.storeName}: ₪{storeTotals[sid]?.toFixed(2)}</span>
            ))}
          </p>
        )}
        <h3 className="cart-step-title">2. {t('cart.paymentTitle')}</h3>
        {stripePk ? (
          <>
            <button type="button" className="btn btn-primary" onClick={handleProceedToPayment} disabled={loading || !canCheckout || !hasValidPhone || !hasAddress}>
              {loading ? t('cart.preparing') : t('cart.proceedToPayment')}
            </button>
            <button type="button" className="btn btn-secondary" onClick={placeOrdersOnly} disabled={loading || !canCheckout || !hasValidPhone || !hasAddress}>
              {loading ? t('cart.placing') : t('cart.placeOrderNoPayment')}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-primary" onClick={placeOrdersOnly} disabled={loading || !canCheckout || !hasValidPhone || !hasAddress}>
              {loading ? t('cart.placing') : t('cart.placeOrder')}
            </button>
            <p className="cart-payment-note">{t('cart.payLaterNote')}</p>
            <button type="button" className="btn btn-secondary cart-card-soon" disabled>
              💳 {t('cart.cardPayment')} <span>{t('shop.soon')}</span>
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function StripeWrapper({ clientSecret, orderIds, totalPrice, onSuccess, onError, t }) {
  if (!stripePromise || !clientSecret) return null
  return (
    <Elements stripe={stripePromise}>
      <CheckoutForm
        clientSecret={clientSecret}
        orderIds={orderIds}
        totalPrice={totalPrice}
        onSuccess={onSuccess}
        onError={onError}
        t={t}
      />
    </Elements>
  )
}
