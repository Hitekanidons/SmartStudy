import { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import {
  CalendarClock, Plus, Pencil, Trash2, RefreshCw, AlertTriangle,
  Save, X, ChevronDown, Clock, Play, Pause, Square, Timer,
  CheckCircle2, Circle, Info,
} from 'lucide-react'
import * as db from '../lib/db'
import {
  sessionActualHours, sessionScheduledHours,
} from '../utils/calc'
import {
  startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth,
  formatTime, formatDate, formatDuration,
} from '../utils/dates'
import Loading from '../components/Loading'
import EmptyState from '../components/EmptyState'
import Modal from '../components/Modal'

const EMPTY_FORM = {
  module_id: '',
  title: '',
  topic: '',
  scheduled_start: '',
  scheduled_end: '',
  actual_start: '',
  actual_end: '',
  completed: false,
  notes: '',
}

function toLocalInput(date) {
  const d = new Date(date)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

function toIsoOrNull(local) {
  if (!local) return null
  const d = new Date(local)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

function roundHours(ms) {
  return Math.round(ms / 36000) / 100 // 2 decimals
}

export default function Planner() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [profile, setProfile] = useState(null)
  const [modules, setModules] = useState([])
  const [sessions, setSessions] = useState([])

  const [view, setView] = useState('today') // today | week | month
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(null)

  // Focus timer
  const [timerStatus, setTimerStatus] = useState('idle') // idle | running | paused
  const [timerAccumMs, setTimerAccumMs] = useState(0)
  const [timerStartedAt, setTimerStartedAt] = useState(null)
  const [timerInitialStart, setTimerInitialStart] = useState(null)
  const [timerModuleId, setTimerModuleId] = useState('')
  const [timerTitle, setTimerTitle] = useState('')
  const [, setTick] = useState(0)
  const tickRef = useRef(null)

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const [p, mods, ss] = await Promise.all([
          db.getProfile(),
          db.listAllModules(),
          db.listStudySessions(),
        ])
        if (!mounted) return
        setProfile(p)
        setModules(mods ?? [])
        setSessions(ss ?? [])
      } catch (err) {
        if (mounted) setError(err?.message || 'Could not load planner.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => {
      mounted = false
    }
  }, [refreshKey])

  // tick for the running timer
  useEffect(() => {
    if (timerStatus !== 'running') {
      if (tickRef.current) {
        clearInterval(tickRef.current)
        tickRef.current = null
      }
      return
    }
    tickRef.current = setInterval(() => setTick((t) => t + 1), 1000)
    return () => {
      if (tickRef.current) clearInterval(tickRef.current)
    }
  }, [timerStatus])

  const dailyTarget = Number(profile?.daily_study_target_hours) || 7
  const weekTarget = dailyTarget * 7

  // Filter sessions by current view range
  const rangeSessions = useMemo(() => {
    const now = new Date()
    let start, end
    if (view === 'today') {
      start = startOfDay(now); end = endOfDay(now)
    } else if (view === 'week') {
      start = startOfWeek(now); end = endOfWeek(now)
    } else {
      start = startOfMonth(now); end = endOfMonth(now)
    }
    return sessions
      .filter((s) => {
        const ref = s.scheduled_start || s.actual_start || s.created_at
        if (!ref) return false
        const d = new Date(ref)
        return d >= start && d <= end
      })
      .sort((a, b) => {
        const da = new Date(a.scheduled_start || a.actual_start || 0).getTime()
        const db_ = new Date(b.scheduled_start || b.actual_start || 0).getTime()
        return da - db_
      })
  }, [sessions, view])

  const todayHours = useMemo(() => {
    const start = startOfDay(); const end = endOfDay()
    return sessions
      .filter((s) => {
        const ref = s.actual_start || s.scheduled_start
        if (!ref) return false
        const d = new Date(ref)
        return d >= start && d <= end
      })
      .reduce((sum, s) => sum + sessionActualHours(s), 0)
  }, [sessions])

  const weekHours = useMemo(() => {
    const start = startOfWeek()
    return sessions
      .filter((s) => {
        const ref = s.actual_start || s.scheduled_start
        return ref && new Date(ref) >= start
      })
      .reduce((sum, s) => sum + sessionActualHours(s), 0)
  }, [sessions])

  const todayPct = dailyTarget > 0 ? Math.min(100, (todayHours / dailyTarget) * 100) : 0
  const weekPct = weekTarget > 0 ? Math.min(100, (weekHours / weekTarget) * 100) : 0

  const moduleMap = useMemo(() => {
    const m = new Map()
    for (const mod of modules) m.set(mod.id, mod)
    return m
  }, [modules])

  // CRUD ---------------------------------------------------------------

  const openCreate = () => {
    const start = new Date()
    start.setMinutes(0, 0, 0)
    start.setHours(start.getHours() + 1)
    const end = new Date(start.getTime() + 60 * 60_000)
    setEditing(null)
    setForm({
      ...EMPTY_FORM,
      module_id: modules[0]?.id ?? '',
      scheduled_start: toLocalInput(start),
      scheduled_end: toLocalInput(end),
    })
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (s) => {
    setEditing(s)
    setForm({
      module_id: s.module_id ?? '',
      title: s.title ?? '',
      topic: s.topic ?? '',
      scheduled_start: s.scheduled_start ? toLocalInput(s.scheduled_start) : '',
      scheduled_end: s.scheduled_end ? toLocalInput(s.scheduled_end) : '',
      actual_start: s.actual_start ? toLocalInput(s.actual_start) : '',
      actual_end: s.actual_end ? toLocalInput(s.actual_end) : '',
      completed: !!s.completed,
      notes: s.notes ?? '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const validate = () => {
    if (!form.scheduled_start || !form.scheduled_end) {
      return 'Scheduled start and end are required.'
    }
    const s = new Date(form.scheduled_start)
    const e = new Date(form.scheduled_end)
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) {
      return 'Enter valid dates.'
    }
    if (e <= s) return 'End must be after start.'
    if (form.actual_start && form.actual_end) {
      const as = new Date(form.actual_start)
      const ae = new Date(form.actual_end)
      if (Number.isNaN(as.getTime()) || Number.isNaN(ae.getTime())) {
        return 'Enter valid actual dates.'
      }
      if (ae <= as) return 'Actual end must be after actual start.'
    }
    return ''
  }

  const handleSave = async (e) => {
    e.preventDefault()
    const v = validate()
    if (v) { setFormError(v); return }
    setFormError('')
    setSaving(true)
    try {
      const payload = {
        module_id: form.module_id || null,
        kind: 'study',
        title: form.title.trim() || null,
        topic: form.topic.trim() || null,
        scheduled_start: toIsoOrNull(form.scheduled_start),
        scheduled_end: toIsoOrNull(form.scheduled_end),
        actual_start: toIsoOrNull(form.actual_start),
        actual_end: toIsoOrNull(form.actual_end),
        completed: !!form.completed,
        notes: form.notes.trim() || null,
      }
      if (editing) {
        await db.updateStudySession(editing.id, payload)
      } else {
        await db.createStudySession(payload)
      }
      setModalOpen(false)
      refresh()
    } catch (err) {
      setFormError(err?.message || 'Could not save session.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      await db.deleteStudySession(confirmDelete.id)
      setConfirmDelete(null)
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not delete session.')
      setConfirmDelete(null)
    }
  }

  const toggleComplete = async (s) => {
    try {
      const now = new Date().toISOString()
      const patch = s.completed
        ? { completed: false }
        : {
            completed: true,
            actual_start: s.actual_start || s.scheduled_start,
            actual_end: s.actual_end || s.scheduled_end,
          }
      await db.updateStudySession(s.id, patch)
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not update session.')
    }
  }

  // Focus timer controls -----------------------------------------------

  const elapsedMs = timerStatus === 'running'
    ? Date.now() - timerStartedAt
    : timerStatus === 'paused'
      ? timerAccumMs
      : 0

  const startTimer = () => {
    if (timerStatus === 'idle') {
      const now = Date.now()
      setTimerStartedAt(now)
      setTimerInitialStart(new Date(now).toISOString())
      setTimerAccumMs(0)
      setTimerStatus('running')
    } else if (timerStatus === 'paused') {
      setTimerStartedAt(Date.now() - timerAccumMs)
      setTimerStatus('running')
    }
  }

  const pauseTimer = () => {
    if (timerStatus !== 'running') return
    const ms = Date.now() - timerStartedAt
    setTimerAccumMs(ms)
    setTimerStartedAt(null)
    setTimerStatus('paused')
  }

  const stopTimer = async () => {
    if (timerStatus === 'idle') return
    const ms = timerStatus === 'running' ? Date.now() - timerStartedAt : timerAccumMs
    const seconds = Math.max(1, Math.round(ms / 1000))
    try {
      await db.createStudySession({
        module_id: timerModuleId || null,
        kind: 'focus',
        title: timerTitle.trim() || 'Focus session',
        topic: null,
        scheduled_start: timerInitialStart,
        scheduled_end: new Date().toISOString(),
        actual_start: timerInitialStart,
        actual_end: new Date().toISOString(),
        focus_seconds: seconds,
        completed: true,
        notes: null,
      })
      setTimerStatus('idle')
      setTimerAccumMs(0)
      setTimerStartedAt(null)
      setTimerInitialStart(null)
      setTimerTitle('')
      setTimerModuleId('')
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not save focus session.')
    }
  }

  // Render -------------------------------------------------------------

  if (loading) return <Loading label="Loading planner…" />

  if (error) {
    return (
      <div className="card p-6">
        <div className="flex items-start gap-3 text-red-700">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">Could not load planner</p>
            <p className="mt-1 text-sm text-gray-600">{error}</p>
          </div>
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      </div>
    )
  }

  const formatElapsed = (ms) => {
    const total = Math.floor(ms / 1000)
    const h = Math.floor(total / 3600)
    const m = Math.floor((total % 3600) / 60)
    const s = total % 60
    const pad = (n) => String(n).padStart(2, '0')
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Study planner</h2>
          <p className="text-sm text-gray-500">
            Daily target {dailyTarget}h · Weekly target {weekTarget}h
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button onClick={openCreate} className="btn-primary">
            <Plus className="h-4 w-4" /> Add session
          </button>
        </div>
      </div>

      {/* Target progress */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                Today's study
              </p>
              <p className="mt-1 text-2xl font-semibold text-gray-900">
                {formatDuration(todayHours * 60)}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Target {dailyTarget}h · {Math.round(todayPct)}%
              </p>
            </div>
            <Clock className="h-5 w-5 text-brand-600" />
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100">
            <div
              className={`h-full rounded-full ${
                todayPct >= 100 ? 'bg-green-500' : todayPct >= 60 ? 'bg-brand-500' : 'bg-amber-500'
              }`}
              style={{ width: `${todayPct}%` }}
            />
          </div>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                This week
              </p>
              <p className="mt-1 text-2xl font-semibold text-gray-900">
                {weekHours.toFixed(1)}h
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Target {weekTarget}h · {Math.round(weekPct)}%
              </p>
            </div>
            <CalendarClock className="h-5 w-5 text-brand-600" />
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100">
            <div
              className={`h-full rounded-full ${
                weekPct >= 100 ? 'bg-green-500' : weekPct >= 60 ? 'bg-brand-500' : 'bg-amber-500'
              }`}
              style={{ width: `${weekPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Focus timer */}
      <div className="card p-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
            <Timer className="h-4 w-4" /> Focus timer
          </h3>
          <span className="text-xs text-gray-500">
            Focus sessions are counted separately from scheduled study
          </span>
        </div>

        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex-1">
            <p className="text-4xl font-semibold tabular-nums text-gray-900">
              {formatElapsed(elapsedMs)}
            </p>
            <p className="text-xs text-gray-500">
              {timerStatus === 'idle' && 'Ready to focus'}
              {timerStatus === 'running' && 'Running…'}
              {timerStatus === 'paused' && 'Paused'}
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:w-80">
            <div className="relative">
              <select
                value={timerModuleId}
                onChange={(e) => setTimerModuleId(e.target.value)}
                className="input appearance-none pr-8"
                disabled={timerStatus !== 'idle'}
              >
                <option value="">No module</option>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} — {m.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </div>
            <input
              value={timerTitle}
              onChange={(e) => setTimerTitle(e.target.value)}
              placeholder="Session title (optional)"
              className="input"
              disabled={timerStatus !== 'idle'}
              maxLength={80}
            />
          </div>

          <div className="flex gap-2">
            {timerStatus === 'idle' && (
              <button onClick={startTimer} className="btn-primary">
                <Play className="h-4 w-4" /> Start
              </button>
            )}
            {timerStatus === 'running' && (
              <>
                <button onClick={pauseTimer} className="btn-secondary">
                  <Pause className="h-4 w-4" /> Pause
                </button>
                <button onClick={stopTimer} className="btn-danger">
                  <Square className="h-4 w-4" /> Stop & save
                </button>
              </>
            )}
            {timerStatus === 'paused' && (
              <>
                <button onClick={startTimer} className="btn-primary">
                  <Play className="h-4 w-4" /> Resume
                </button>
                <button onClick={stopTimer} className="btn-danger">
                  <Square className="h-4 w-4" /> Stop & save
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* View tabs */}
      <div className="flex items-center gap-1 rounded-lg bg-gray-100 p-1 text-sm">
        {['today', 'week', 'month'].map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`flex-1 rounded-md px-3 py-1.5 font-medium capitalize transition ${
              view === v
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            {v}
          </button>
        ))}
      </div>

      {/* Sessions list */}
      {rangeSessions.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title={`No sessions ${view === 'today' ? 'today' : view === 'week' ? 'this week' : 'this month'}`}
          description="Add a study session to plan your time."
          action={
            <button onClick={openCreate} className="btn-primary">
              <Plus className="h-4 w-4" /> Add session
            </button>
          }
        />
      ) : (
        <div className="space-y-2">
          {rangeSessions.map((s) => {
            const mod = moduleMap.get(s.module_id)
            const schedH = sessionScheduledHours(s)
            const actualH = sessionActualHours(s)
            const isFocus = s.kind === 'focus'
            return (
              <div
                key={s.id}
                className={`card p-3 ${s.completed ? 'bg-gray-50/60' : ''}`}
              >
                <div className="flex items-start gap-3">
                  <button
                    onClick={() => toggleComplete(s)}
                    className="mt-0.5 shrink-0 text-gray-400 hover:text-brand-600"
                    aria-label="Toggle complete"
                  >
                    {s.completed
                      ? <CheckCircle2 className="h-5 w-5 text-green-600" />
                      : <Circle className="h-5 w-5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className={`text-sm font-medium ${s.completed ? 'text-gray-500 line-through' : 'text-gray-900'}`}>
                        {s.title || (isFocus ? 'Focus session' : 'Study session')}
                      </p>
                      {isFocus && (
                        <span className="badge bg-purple-100 text-purple-700">Focus</span>
                      )}
                      {mod && (
                        <span className="badge" style={{ backgroundColor: `${mod.color}20`, color: mod.color }}>
                          {mod.code}
                        </span>
                      )}
                    </div>
                    {s.topic && (
                      <p className="mt-0.5 text-xs text-gray-600">{s.topic}</p>
                    )}
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-gray-500">
                      {s.scheduled_start && (
                        <span>
                          {formatDate(s.scheduled_start)} · {formatTime(s.scheduled_start)}
                          {s.scheduled_end ? `–${formatTime(s.scheduled_end)}` : ''}
                        </span>
                      )}
                      {schedH > 0 && <span>Scheduled {formatDuration(schedH * 60)}</span>}
                      {actualH > 0 && <span>Actual {formatDuration(actualH * 60)}</span>}
                    </p>
                    {s.notes && (
                      <p className="mt-1 text-xs text-gray-500">{s.notes}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => openEdit(s)}
                      className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                      aria-label="Edit"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setConfirmDelete(s)}
                      className="rounded-md p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-600"
                      aria-label="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Add / Edit modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit session' : 'Add session'}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary" disabled={saving}>
              <X className="h-4 w-4" /> Cancel
            </button>
            <button type="submit" form="session-form" className="btn-primary" disabled={saving}>
              <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        <form id="session-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="label" htmlFor="s-module">Module</label>
            <div className="relative">
              <select
                id="s-module"
                value={form.module_id}
                onChange={(e) => setForm((f) => ({ ...f, module_id: e.target.value }))}
                className="input appearance-none pr-8"
              >
                <option value="">No module</option>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>{m.code} — {m.name}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="s-title">Title</label>
            <input
              id="s-title"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className="input"
              placeholder="e.g. Chapter 3 revision"
              maxLength={80}
            />
          </div>

          <div>
            <label className="label" htmlFor="s-topic">Topic</label>
            <input
              id="s-topic"
              value={form.topic}
              onChange={(e) => setForm((f) => ({ ...f, topic: e.target.value }))}
              className="input"
              placeholder="Optional"
              maxLength={120}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="s-start">Scheduled start</label>
              <input
                id="s-start"
                type="datetime-local"
                value={form.scheduled_start}
                onChange={(e) => setForm((f) => ({ ...f, scheduled_start: e.target.value }))}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="s-end">Scheduled end</label>
              <input
                id="s-end"
                type="datetime-local"
                value={form.scheduled_end}
                onChange={(e) => setForm((f) => ({ ...f, scheduled_end: e.target.value }))}
                className="input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="s-astart">Actual start</label>
              <input
                id="s-astart"
                type="datetime-local"
                value={form.actual_start}
                onChange={(e) => setForm((f) => ({ ...f, actual_start: e.target.value }))}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="s-aend">Actual end</label>
              <input
                id="s-aend"
                type="datetime-local"
                value={form.actual_end}
                onChange={(e) => setForm((f) => ({ ...f, actual_end: e.target.value }))}
                className="input"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={form.completed}
              onChange={(e) => setForm((f) => ({ ...f, completed: e.target.checked }))}
              className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
            />
            Mark as completed
          </label>

          <div>
            <label className="label" htmlFor="s-notes">Notes</label>
            <textarea
              id="s-notes"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              className="input min-h-16"
              placeholder="Optional"
              maxLength={500}
            />
          </div>

          {formError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
        </form>
      </Modal>

      {/* Delete confirmation */}
      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Delete session?"
        size="sm"
        footer={
          <>
            <button onClick={() => setConfirmDelete(null)} className="btn-secondary">
              <X className="h-4 w-4" /> Cancel
            </button>
            <button onClick={handleDelete} className="btn-danger">
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          This will remove{' '}
          <span className="font-medium text-gray-900">
            {confirmDelete?.title || 'this session'}
          </span>
          . This cannot be undone.
        </p>
      </Modal>
    </div>
  )
}