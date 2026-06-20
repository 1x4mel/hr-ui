/**
 * Offline check-in queue backed by IndexedDB (plan v5 §18.9 PWA strategy).
 *
 * Each attempt stores: the full mobile_checkin payload + client_request_id
 * (idempotency) + intended_work_date + client_timestamp (used by the server to
 * honor the original tap time during sync) + a state machine:
 *
 *   pending → syncing → completed
 *                     ↘ rejected   (e.g. "Kỳ công đã khóa", "> 72h backdate")
 *
 * On app boot / online event, runSync() flushes the pending attempts. The
 * server is the authority on lock-period / 72h backdate rules; we only persist
 * the outcome it returns.
 *
 * Singleton — one shared queue across the app.
 */

import { mobileCheckin } from '../api/index.js'

const DB_NAME = 'gege_hr'
const STORE = 'checkin_queue'
const DB_VERSION = 1
const BACKDATE_LIMIT_MS = 72 * 60 * 60 * 1000 // 72h anti-backdate (plan §18.9)

let _dbPromise = null

function openDb() {
  if (_dbPromise) return _dbPromise
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'client_request_id' })
        store.createIndex('state', 'state', { unique: false })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return _dbPromise
}

function tx(db, mode) {
  return db.transaction(STORE, mode).objectStore(STORE)
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function enqueueCheckin(attempt) {
  const db = await openDb()
  const record = {
    state: 'pending',
    created_at: Date.now(),
    attempts: 0,
    last_error: '',
    ...attempt,
  }
  await reqToPromise(tx(db, 'readwrite').add(record))
  return record
}

export async function getPending() {
  const db = await openDb()
  const all = await reqToPromise(tx(db, 'readonly').getAll())
  return all.filter(r => r.state === 'pending' || r.state === 'rejected')
}

export async function getAll() {
  const db = await openDb()
  return reqToPromise(tx(db, 'readonly').getAll())
}

export async function updateRecord(clientRequestId, patch) {
  const db = await openDb()
  const store = tx(db, 'readwrite')
  const rec = await reqToPromise(store.get(clientRequestId))
  if (!rec) return null
  Object.assign(rec, patch)
  await reqToPromise(store.put(rec))
  return rec
}

export async function removeRecord(clientRequestId) {
  const db = await openDb()
  await reqToPromise(tx(db, 'readwrite').delete(clientRequestId))
}

function isBackdated(record) {
  const ts = record.client_timestamp ? Date.parse(record.client_timestamp) : record.created_at
  return Number.isNaN(ts) || Date.now() - ts > BACKDATE_LIMIT_MS
}

/**
 * Flush the queue. `onResult(record)` is invoked after each attempt so the UI
 * (FailedQueueBanner) can react to completed/rejected transitions.
 * @param {(record: object) => void} [onResult]
 */
export async function runSync(onResult) {
  const pending = await getPending()
  for (const record of pending) {
    if (record.state === 'rejected') continue

    if (isBackdated(record)) {
      const updated = await updateRecord(record.client_request_id, {
        state: 'rejected',
        last_error: 'Quá 72 giờ — không thể đồng bộ lượt chấm công cũ',
      })
      onResult?.(updated)
      continue
    }

    await updateRecord(record.client_request_id, { state: 'syncing' })
    try {
      const result = await mobileCheckin(record.payload)
      const updated = await updateRecord(record.client_request_id, {
        state: 'completed',
        result,
        attempts: (record.attempts || 0) + 1,
        last_error: '',
      })
      onResult?.(updated)
    } catch (err) {
      const msg = err && err.message ? err.message : 'Đồng bộ thất bại'
      // Locked-period / permanent failures surface as "rejected"; transient
      // network/server errors stay "pending" so the next run retries.
      const permanent = /kh[oó]a|locked|72h|qu[aá] 72/i.test(msg)
      const updated = await updateRecord(record.client_request_id, {
        state: permanent ? 'rejected' : 'pending',
        attempts: (record.attempts || 0) + 1,
        last_error: msg,
      })
      onResult?.(updated)
    }
  }
}
