<template>
  <div
    ref="root"
    class="relative"
  >
    <!-- Bell trigger -->
    <button
      type="button"
      class="relative w-9 h-9 flex items-center justify-center rounded-lg text-app-text-secondary hover:bg-indigo-500/10 hover:text-indigo-600 transition"
      :title="unavailable ? 'Thông báo (chưa khả dụng)' : 'Thông báo'"
      aria-label="Thông báo"
      @click="toggleOpen"
    >
      <span class="text-lg">🔔</span>
      <span
        v-if="unreadCount > 0"
        class="absolute -top-0.5 -right-0.5 bg-red-500 text-white text-[9px] font-bold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center ring-2 ring-app-surface"
      >
        {{ unreadCount > 99 ? '99+' : unreadCount }}
      </span>
    </button>

    <!-- Dropdown panel -->
    <transition name="notif-pop">
      <div
        v-if="open"
        class="absolute right-0 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] bg-app-surface border border-app-border rounded-xl shadow-2xl z-50 overflow-hidden flex flex-col"
        style="max-height: min(70vh, 32rem);"
      >
        <!-- Header -->
        <div class="flex items-center justify-between px-4 py-3 border-b border-app-border">
          <p class="text-app-text-primary font-bold text-sm">
            Thông báo
          </p>
          <button
            v-if="unreadCount > 0"
            type="button"
            class="text-[11px] font-medium text-indigo-600 hover:text-indigo-500 transition"
            @click="onMarkAllRead"
          >
            Đánh dấu đã đọc tất cả
          </button>
        </div>

        <!-- Body -->
        <div class="flex-1 overflow-y-auto overscroll-y-contain">
          <!-- Loading skeleton -->
          <div
            v-if="loading && !hasAny"
            class="px-4 py-6 space-y-3"
          >
            <div
              v-for="i in 3"
              :key="i"
              class="flex gap-3 animate-pulse"
            >
              <div class="w-9 h-9 rounded-full bg-app-border" />
              <div class="flex-1 space-y-2 py-1">
                <div class="h-3 w-2/3 rounded bg-app-border" />
                <div class="h-3 w-full rounded bg-app-border" />
              </div>
            </div>
          </div>

          <!-- Backend not shipped -->
          <div
            v-else-if="unavailable"
            class="px-4 py-8 text-center"
          >
            <p class="text-3xl mb-2">
              🔕
            </p>
            <p class="text-app-text-secondary text-sm font-medium">
              Thông báo chưa khả dụng
            </p>
            <p class="text-app-text-muted text-xs mt-1">
              Tính năng sẽ hoạt động khi hệ thống cập nhật.
            </p>
          </div>

          <!-- Empty -->
          <div
            v-else-if="!hasAny"
            class="px-4 py-8 text-center"
          >
            <p class="text-3xl mb-2">
              📭
            </p>
            <p class="text-app-text-secondary text-sm font-medium">
              Chưa có thông báo
            </p>
            <p class="text-app-text-muted text-xs mt-1">
              Bạn sẽ thấy các cập nhật chấm công, nghỉ phép, lương ở đây.
            </p>
          </div>

          <!-- List -->
          <ul
            v-else
            class="divide-y divide-app-border"
          >
            <li
              v-for="n in notifications"
              :key="n.name"
            >
              <button
                type="button"
                class="w-full flex gap-3 px-4 py-3 text-left transition hover:bg-indigo-500/5"
                :class="!isRead(n) ? 'bg-indigo-500/[0.04]' : ''"
                @click="onRowClick(n)"
              >
                <!-- Icon / unread dot -->
                <span class="relative shrink-0">
                  <span
                    class="w-9 h-9 rounded-full flex items-center justify-center text-base"
                    :class="iconWrapClass(n)"
                  >{{ iconFor(n) }}</span>
                  <span
                    v-if="!isRead(n)"
                    class="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-indigo-600 ring-2 ring-app-surface"
                  />
                </span>
                <!-- Content -->
                <span class="flex-1 min-w-0">
                  <span class="flex items-center gap-2">
                    <span class="text-app-text-primary text-xs font-bold truncate">{{ n.title || typeLabel(n) }}</span>
                  </span>
                  <span
                    v-if="n.message"
                    class="block text-app-text-secondary text-xs mt-0.5 line-clamp-2"
                  >{{ n.message }}</span>
                  <span class="block text-app-text-muted text-[10px] mt-1">{{ typeLabel(n) }} · {{ timeAgo(n) }}</span>
                </span>
              </button>
            </li>
          </ul>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useNotification } from '../composables/useNotification.js'
import { useNotify } from '../composables/useNotify.js'
import {
  notificationTypeLabel,
  notificationTypeIcon,
  notificationBadgeStatus,
} from '../utils/hrStatus.js'
import { formatTimeAgo } from '../utils/format.js'
import { hrStatusBadge } from '../utils/hrStatus.js'

const router = useRouter()
const { success: notifySuccess, error: notifyError } = useNotify()
const {
  notifications,
  unreadCount,
  loading,
  unavailable,
  hasAny,
  load,
  markRead,
  markAllRead,
} = useNotification()

const open = ref(false)
const root = ref(null)

function isRead(n) {
  return n && (n.read === true || n.read === 1 || n.read === '1')
}
function typeLabel(n) {
  return notificationTypeLabel(n && n.notification_type)
}
function iconFor(n) {
  return notificationTypeIcon(n && n.notification_type)
}
function timeAgo(n) {
  const ts = n && (n.creation || n.read_at || n.created_at)
  if (!ts) return ''
  return formatTimeAgo(ts) || ''
}
function iconWrapClass(n) {
  return hrStatusBadge(notificationBadgeStatus(n && n.notification_type))
}

function toggleOpen() {
  open.value = !open.value
  if (open.value && !hasAny.value && !unavailable.value) {
    load({ force: false }).catch(() => {})
  }
}

function close() {
  open.value = false
}

async function onRowClick(n) {
  if (!n) return
  // Mark read first (optimistic) for instant feedback.
  if (!isRead(n)) {
    try {
      await markRead(n.name)
    } catch {
      /* keep going — navigation still allowed */
    }
  }
  // Deep link if the notification carries one.
  const url = n && (n.action_url || '')
  if (url) {
    if (/^https?:\/\//i.test(url)) {
      window.open(url, '_blank')
    } else if (url.startsWith('/')) {
      close()
      router.push(url)
    }
  }
}

async function onMarkAllRead() {
  try {
    await markAllRead()
    notifySuccess('Đã đánh dấu tất cả là đã đọc')
  } catch (e) {
    notifyError(String(e && e.message ? e.message : 'Không thể cập nhật'))
  }
}

// ── Click-outside to close ────────────────────────────────────────────────
function onDocClick(e) {
  if (!open.value) return
  if (root.value && !root.value.contains(e.target)) close()
}

onMounted(() => {
  document.addEventListener('click', onDocClick)
  // Preload the count so the bell badge is accurate immediately on shell mount.
  load({ force: false }).catch(() => {})
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
})
</script>

<style>
.notif-pop-enter-active,
.notif-pop-leave-active {
  transition: all 0.15s cubic-bezier(0.4, 0, 0.2, 1);
}
.notif-pop-enter-from,
.notif-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.98);
}
.line-clamp-2 {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
