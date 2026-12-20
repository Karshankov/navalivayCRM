const DB_NAME = 'navalivay_storefront_cache'
const DB_VERSION = 1
const STORE_NAME = 'catalog'

export interface CatalogIdbPayload<TCat = unknown, TProd = unknown> {
  revision: string
  savedAt: number
  categories: TCat[]
  allProducts: TProd[]
}

function getIdb(): IDBFactory | null {
  if (typeof indexedDB === 'undefined') return null
  return indexedDB
}

function openDb(): Promise<IDBDatabase | null> {
  const idb = getIdb()
  if (!idb) return Promise.resolve(null)

  return new Promise((resolve) => {
    try {
      const req = idb.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function readCatalogIdb<TCat = unknown, TProd = unknown>(
  key: string,
): Promise<CatalogIdbPayload<TCat, TProd> | null> {
  const db = await openDb()
  if (!db) return null

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const store = tx.objectStore(STORE_NAME)
      const req = store.get(key)
      req.onsuccess = () => {
        const val = req.result as CatalogIdbPayload<TCat, TProd> | undefined
        if (
          !val ||
          typeof val.revision !== 'string' ||
          !Array.isArray(val.categories) ||
          !Array.isArray(val.allProducts)
        ) {
          resolve(null)
          return
        }
        resolve(val)
      }
      req.onerror = () => resolve(null)
      tx.oncomplete = () => db.close()
      tx.onabort = () => db.close()
    } catch {
      db.close()
      resolve(null)
    }
  })
}

export async function writeCatalogIdb<TCat = unknown, TProd = unknown>(
  key: string,
  payload: CatalogIdbPayload<TCat, TProd>,
  keepKeys: string[] = [],
): Promise<void> {
  const db = await openDb()
  if (!db) return

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      store.put(payload, key)

      if (keepKeys.length > 0 && typeof store.getAllKeys === 'function') {
        const keepSet = new Set([key, ...keepKeys])
        const keysReq = store.getAllKeys()
        keysReq.onsuccess = () => {
          const keys = keysReq.result || []
          for (const k of keys) {
            if (typeof k === 'string' && !keepSet.has(k)) {
              store.delete(k)
            }
          }
        }
      }

      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onerror = () => {
        db.close()
        resolve()
      }
      tx.onabort = () => {
        db.close()
        resolve()
      }
    } catch {
      db.close()
      resolve()
    }
  })
}
