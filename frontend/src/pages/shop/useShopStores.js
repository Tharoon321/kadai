import { useState } from 'react'
import { myStores } from '../../api'
import { useApi } from '../../useApi'

const STORAGE_KEY = 'kadai.shop.store'

// The shopkeeper's stores and which one is selected (remembered in this browser).
export function useShopStores() {
  const { loading, error, data, retry } = useApi(myStores, [])
  const [selectedId, setSelectedId] = useState(() => {
    try {
      return Number(localStorage.getItem(STORAGE_KEY)) || null
    } catch {
      return null
    }
  })

  const stores = data || []
  const store = stores.find((s) => s.store_id === selectedId) || stores[0] || null

  function select(storeId) {
    setSelectedId(storeId)
    try {
      localStorage.setItem(STORAGE_KEY, String(storeId))
    } catch {
      // not remembered, still works now
    }
  }

  return { loading: loading && !data, error, stores, store, select, reload: retry }
}
