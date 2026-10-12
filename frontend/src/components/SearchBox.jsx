import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

// Search input used on Home and on the results page.
export default function SearchBox({ initial = '', autoFocus = false }) {
  const [text, setText] = useState(initial)
  const navigate = useNavigate()

  function submit(event) {
    event.preventDefault()
    const q = text.trim()
    if (q) navigate(`/search?q=${encodeURIComponent(q)}`)
  }

  return (
    <form className="search-box" onSubmit={submit} role="search">
      <label htmlFor="search" className="visually-hidden">Search for a product</label>
      <input
        id="search"
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Tomato, paal, notebook, paracetamol…"
        maxLength={100}
        autoFocus={autoFocus}
        enterKeyHint="search"
      />
      <button type="submit" className="button primary" disabled={!text.trim()}>Search</button>
    </form>
  )
}
