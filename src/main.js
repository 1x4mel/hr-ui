import { createApp } from 'vue'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import './style.css'
import App from './App.vue'
import router from './router/index.js'
import { DEFAULT_PORTAL_TIMEZONE } from './utils/constants.js'

// Day.js setup (plan v5 §2.7): all attendance time logic must use Day.js with
// the portal timezone (default Asia/Ho_Chi_Minh). Registered globally here.
dayjs.extend(utc)
dayjs.extend(timezone)
dayjs.tz.setDefault(DEFAULT_PORTAL_TIMEZONE)

/** Reactive-ish portal timezone getter. Phase 1: static default.
 *  Phase 2+ will read this from useHrAuth().portalTimezone (auth.me). */
export function getPortalTimezone() {
  return DEFAULT_PORTAL_TIMEZONE
}

createApp(App).use(router).mount('#app')
