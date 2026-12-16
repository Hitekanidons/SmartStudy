import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  BookOpen,
  Calculator,
  CalendarClock,
  ListChecks,
  GraduationCap,
  FileText,
  Target,
  BarChart3,
  Settings as SettingsIcon,
  Menu,
  X,
  LogOut,
  Bell,
  Check,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import * as db from '../lib/db'
import { humanizeRelative } from '../utils/dates'

const NAV = [
  { to: '/',        label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/modules', label: 'Modules',   icon: BookOpen },
  { to: '/marks',   label: 'Marks',     icon: Calculator },
  { to: '/planner', label: 'Planner',   icon: CalendarClock },
  { to: '/tasks',   label: 'Tasks',     icon: ListChecks },
  { to: '/exams',   label: 'Exams',     icon: GraduationCap },
  { to: '/notes',   label: 'Notes',     icon: FileText },
  { to: '/goals',   label: 'Goals',     icon: Target },
  { to: '/reports', label: 'Reports',   icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
]

export default function Layout() {
  const { user, signOut } = useAuth()
  const location = useLocation()

  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const notifRef = useRef(null)

  // close drawer on route change
  useEffect(() => {
    setSidebarOpen(false)
  }, [location.pathname])

  // load notifications every 60s
  useEffect(() => {
    let mounted = true
    const load = async () => {
      try {
        const data = await db.listNotifications()
        if (mounted) setNotifications(data ?? [])
      } catch {
        /* silent — non-critical */
      }
    }
    load()
    const id = setInterval(load, 60_000)
    return () => {
      mounted = false
      clearInterval(id)
    }
  }, [])

  // close notifications on outside click
  useEffect(() => {
    if (!notifOpen) return
    const onClick = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [notifOpen])

  const unread = notifications.filter((n) => !n.read).length

  const currentNav = NAV.find((n) =>
    n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)
  )
  const title = currentNav?.label ?? 'HitekaniSmartStudy'

  const markAllRead = async () => {
    try {
      await db.markAllNotificationsRead()
      setNotifications((ns) => ns.map((n) => ({ ...n, read: true })))
    } catch {
      /* silent */
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform border-r border-gray-200 bg-white transition-transform duration-200 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-gray-200 px-4 py-4">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">
                H
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-900">
                  HitekaniSmartStudy
                </p>
                <p className="text-xs text-gray-500">UMP · BICT 2027</p>
              </div>
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="rounded-lg p-1 text-gray-500 hover:bg-gray-100 lg:hidden"
              aria-label="Close sidebar"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-3">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-gray-700 hover:bg-gray-100'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="border-t border-gray-200 p-3">
            <div className="mb-2 truncate px-2 text-xs text-gray-500">
              {user?.email}
            </div>
            <button
              onClick={() => signOut()}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-gray-200 bg-white/90 px-4 py-3 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-gray-600 hover:bg-gray-100 lg:hidden"
              aria-label="Open sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-lg font-semibold text-gray-900">{title}</h1>
          </div>

          <div className="relative" ref={notifRef}>
            <button
              onClick={() => setNotifOpen((o) => !o)}
              className="relative rounded-lg p-2 text-gray-600 hover:bg-gray-100"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg">
                <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
                  <p className="text-sm font-semibold text-gray-900">
                    Notifications
                  </p>
                  {unread > 0 && (
                    <button
                      onClick={markAllRead}
                      className="flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
                    >
                      <Check className="h-3 w-3" /> Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-96 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="px-4 py-8 text-center text-sm text-gray-500">
                      No notifications yet.
                    </p>
                  ) : (
                    notifications.slice(0, 20).map((n) => (
                      <div
                        key={n.id}
                        className={`border-b border-gray-100 px-4 py-3 last:border-0 ${
                          n.read ? '' : 'bg-brand-50/40'
                        }`}
                      >
                        <p className="text-sm font-medium text-gray-900">
                          {n.title}
                        </p>
                        {n.message && (
                          <p className="mt-0.5 text-xs text-gray-600">
                            {n.message}
                          </p>
                        )}
                        <p className="mt-1 text-[11px] text-gray-400">
                          {humanizeRelative(n.created_at)}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 py-4 lg:px-6 lg:py-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}