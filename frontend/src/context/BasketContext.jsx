// The shopping list for basket compare, kept in this browser: [{ name, qty, unit }].
// unit is the pack size to compare, e.g. '1 kg'. Without it, the size nearby shops sell is used.
import { createContext, useContext, useState } from 'react'

const STORAGE_KEY = 'kadai.basket'
const MAX_ITEMS = 30

function loadSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (Array.isArray(saved)) return saved.filter((item) => item?.name && item.qty >= 1)
  } catch {
    // storage blocked or broken: start empty
  }
  return []
}

const BasketContext = createContext(null)

export function BasketProvider({ children }) {
  const [items, setItems] = useState(loadSaved)

  function update(next) {
    setItems(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // not saved, still works for this visit
    }
  }

  const has = (name) => items.some((item) => item.name === name.trim().toLowerCase())

  function add(name) {
    const clean = name.trim().toLowerCase()
    if (!clean || has(clean) || items.length >= MAX_ITEMS) return
    update([...items, { name: clean, qty: 1 }])
  }

  const setQty = (name, qty) =>
    update(items.map((item) => (item.name === name ? { ...item, qty: Math.min(Math.max(qty, 1), 100) } : item)))

  const setUnit = (name, unit) =>
    update(items.map((item) => (item.name === name ? { ...item, unit: unit || undefined } : item)))

  const remove = (name) => update(items.filter((item) => item.name !== name))
  const clear = () => update([])

  return (
    <BasketContext.Provider value={{ items, has, add, setQty, setUnit, remove, clear, full: items.length >= MAX_ITEMS }}>
      {children}
    </BasketContext.Provider>
  )
}

export const useBasket = () => useContext(BasketContext)
