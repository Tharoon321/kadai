// Shown only when a shopkeeper has more than one shop.
export default function StoreSwitcher({ stores, store, onSelect }) {
  if (stores.length < 2) return null
  return (
    <label className="radius store-switcher">
      Shop
      <select value={store.store_id} onChange={(e) => onSelect(Number(e.target.value))}>
        {stores.map((s) => <option key={s.store_id} value={s.store_id}>{s.name}</option>)}
      </select>
    </label>
  )
}
