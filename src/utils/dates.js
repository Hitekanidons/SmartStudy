// Date helpers — Monday-first weeks (South African convention)

export function startOfDay(d = new Date()) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

export function endOfDay(d = new Date()) {
  const x = new Date(d)
  x.setHours(23, 59, 59, 999)
  return x
}

export function startOfWeek(d = new Date()) {
  const x = startOfDay(d)
  const day = x.getDay() // 0 = Sun, 1 = Mon, …, 6 = Sat
  const diff = day === 0 ? -6 : 1 - day
  x.setDate(x.getDate() + diff)
  return x
}

export function endOfWeek(d = new Date()) {
  const x = startOfWeek(d)
  x.setDate(x.getDate() + 6)
  return endOfDay(x)
}

export function startOfMonth(d = new Date()) {
  const x = startOfDay(d)
  x.setDate(1)
  return x
}

export function endOfMonth(d = new Date()) {
  const x = startOfMonth(d)
  x.setMonth(x.getMonth() + 1)
  x.setDate(0)
  return endOfDay(x)
}

export function isoDate(d = new Date()) {
  const x = new Date(d)
  const y = x.getFullYear()
  const m = String(x.getMonth() + 1).padStart(2, '0')
  const dd = String(x.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}

export function formatDate(d) {
  if (!d) return '—'
  const x = new Date(d)
  if (Number.isNaN(x.getTime())) return '—'
  return x.toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
  })
}

export function formatDateTime(d) {
  if (!d) return '—'
  const x = new Date(d)
  if (Number.isNaN(x.getTime())) return '—'
  return x.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

export function formatTime(d) {
  if (!d) return '—'
  const x = new Date(d)
  if (Number.isNaN(x.getTime())) return '—'
  return x.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

export function formatDuration(minutes) {
  const m = Math.max(0, Math.round(minutes))
  const h = Math.floor(m / 60)
  const r = m % 60
  if (h === 0) return `${r}m`
  if (r === 0) return `${h}h`
  return `${h}h ${r}m`
}

export function durationHours(start, end) {
  if (!start || !end) return 0
  const ms = new Date(end) - new Date(start)
  if (Number.isNaN(ms) || ms <= 0) return 0
  return ms / 3_600_000
}

export function daysUntil(target) {
  if (!target) return Infinity
  const t = startOfDay(new Date(target))
  const today = startOfDay(new Date())
  return Math.round((t - today) / 86_400_000)
}

export function hoursUntil(target) {
  if (!target) return Infinity
  return (new Date(target) - new Date()) / 3_600_000
}

export function isOverdue(d) {
  return daysUntil(d) < 0
}

export function isToday(d) {
  return daysUntil(d) === 0
}

export function isThisWeek(d) {
  if (!d) return false
  const x = new Date(d)
  const s = startOfWeek()
  const e = new Date(s.getTime() + 7 * 86_400_000)
  return x >= s && x < e
}

export function humanizeDueDate(d) {
  const days = daysUntil(d)
  if (days === Infinity) return 'No date'
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days === -1) return 'Yesterday'
  if (days < 0) return `${Math.abs(days)} days overdue`
  if (days < 7) return `In ${days} days`
  if (days < 30) {
    const weeks = Math.round(days / 7)
    return `In ${weeks} week${weeks > 1 ? 's' : ''}`
  }
  return formatDate(d)
}

export function humanizeRelative(d) {
  if (!d) return '—'
  const ms = Date.now() - new Date(d).getTime()
  const mins = Math.floor(ms / 60_000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d ago`
  return formatDate(d)
}