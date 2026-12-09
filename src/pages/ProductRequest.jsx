import { useState } from 'react'
import { Link } from 'react-router-dom'
import { sendProductRequest } from '../api/api'
import { useLanguage } from '../context/LanguageContext'
import './Auth.css'

// "Didn't find it? We'll bring it cheaper": a short form; the request is emailed to the team.
export default function ProductRequest() {
  const { t } = useLanguage()
  const [form, setForm] = useState({ name: '', phone: '', description: '', link: '' })
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await sendProductRequest(form)
      setSent(true)
    } catch (err) {
      setError(err.message || t('request.failed'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-page">
      <h1>🔎 {t('request.title')}</h1>
      {sent ? (
        <div className="auth-success-box">
          <p>{t('request.sent')}</p>
          <Link to="/" className="btn btn-primary">{t('cart.browseStores')}</Link>
        </div>
      ) : (
        <>
          <p className="auth-subtitle">{t('request.subtitle')}</p>
          <form className="auth-form" onSubmit={handleSubmit}>
            {error && <div className="auth-error">{error}</div>}
            <label>
              {t('request.what')}
              <textarea value={form.description} onChange={set('description')} required maxLength={1000} rows={4} placeholder={t('request.whatHint')} />
            </label>
            <label>
              {t('request.link')}
              <input type="url" value={form.link} onChange={set('link')} maxLength={500} placeholder="https://" />
            </label>
            <label>
              {t('request.name')}
              <input value={form.name} onChange={set('name')} required maxLength={120} autoComplete="name" />
            </label>
            <label>
              {t('request.phone')}
              <input type="tel" value={form.phone} onChange={set('phone')} required maxLength={20} autoComplete="tel" placeholder="050-1234567" />
            </label>
            <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
              {loading ? t('auth.sending') : t('request.send')}
            </button>
          </form>
        </>
      )}
    </div>
  )
}
