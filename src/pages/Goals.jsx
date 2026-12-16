import { useEffect, useState, useMemo, useCallback } from 'react'
import {
  Target, Plus, Pencil, Trash2, RefreshCw, AlertTriangle,
  Save, X, ChevronDown, CheckCircle2, Circle, Flag,
  TrendingUp, Trophy,
} from 'lucide-react'
import * as db from '../lib/db'
import { moduleMarkSummary, unweightedAverage } from '../utils/calc'
import { formatDate, humanizeDueDate, isOverdue } from '../utils/dates'
import Loading from '../components/Loading'
import EmptyState from '../components/EmptyState'
import Modal from '../components/Modal'

const CATEGORIES = [
  { value: 'academic', label: 'Academic' },
  { value: 'personal', label: 'Personal' },
  { value: 'other',    label: 'Other' },
]

const TIMEFRAMES = [
  { value: 'annual',   label: 'Annual' },
  { value: 'semester', label: 'Semester' },
  { value: 'monthly',  label: 'Monthly' },
  { value: 'weekly',   label: 'Weekly' },
  { value: 'daily',    label: 'Daily' },
]

const STATUSES = [
  { value: 'active',    label: 'Active',    tone: 'bg-brand-100 text-brand-700' },
  { value: 'completed', label: 'Completed', tone: 'bg-green-100 text-green-700' },
  { value: 'paused',    label: 'Paused',    tone: 'bg-amber-100 text-amber-700' },
  { value: 'abandoned', label: 'Abandoned', tone: 'bg-gray-100 text-gray-600' },
]

const EMPTY_FORM = {
  title: '',
  description: '',
  category: 'academic',
  timeframe: 'monthly',
  target_value: '',
  current_value: 0,
  unit: '',
  due_date: '',
  status: 'active',
}

export default function Goals() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [profile, setProfile] = useState(null)
  const [modules, setModules] = useState([])
  const [assessments, setAssessments] = useState([])
  const [goals, setGoals] = useState([])

  const [filter, setFilter] = useState('active') // all | active | completed | paused
  const [timeframeFilter, setTimeframeFilter] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formErr, setFormErr] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(null)

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const [p, mods, ass, gls] = await Promise.all([
          db.getProfile(),
          db.listAllModules(),
          db.listAllAssessments(),
          db.listGoals(),
        ])
        if (!mounted) return
        setProfile(p)
        setModules(mods ?? [])
        setAssessments(ass ?? [])
        setGoals(gls ?? [])
      } catch (err) {
        if (mounted) setError(err?.message || 'Could not load goals.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => {
      mounted = false
    }
  }, [refreshKey])

  const target = Number(profile?.target_average) || 95

  // Live current average (from assessments)
  const currentAvg = useMemo(() => {
    const byMod = new Map()
    for (const a of assessments) {
      if (!byMod.has(a.module_id)) byMod.set(a.module_id, [])
      byMod.get(a.module_id).push(a)
    }
    const entries = []
    for (const m of modules) {
      const list = byMod.get(m.id) ?? []
      const s = moduleMarkSummary(list)
      const mark = s.isFinal ? s.finalMark : s.currentPercent
      if (mark != null) entries.push({ mark })
    }
    return unweightedAverage(entries)
  }, [modules, assessments])

  const gapToTarget = currentAvg != null ? target - currentAvg : null

  // Filtered goals
  const filteredGoals = useMemo(() => {
    return goals
      .filter((g) => {
        if (filter !== 'all' && g.status !== filter) return false
        if (timeframeFilter && g.timeframe !== timeframeFilter) return false
        return true
      })
      .sort((a, b) => {
        // Order by timeframe (annual → daily), then by created_at desc
        const order = { annual: 0, semester: 1, monthly: 2, weekly: 3, daily: 4 }
        const ta = order[a.timeframe] ?? 99
        const tb = order[b.timeframe] ?? 99
        if (ta !== tb) return ta - tb
        return new Date(b.created_at) - new Date(a.created_at)
      })
  }, [goals, filter, timeframeFilter])

  const counts = useMemo(() => {
    const c = { all: goals.length, active: 0, completed: 0, paused: 0, abandoned: 0 }
    for (const g of goals) c[g.status] = (c[g.status] || 0) + 1
    return c
  }, [goals])

  // CRUD
  const openCreate = () => {
    setEditing(null)
    setForm({ ...EMPTY_FORM })
    setFormErr('')
    setModalOpen(true)
  }
  const openEdit = (g) => {
    setEditing(g)
    setForm({
      title: g.title,
      description: g.description ?? '',
      category: g.category,
      timeframe: g.timeframe,
      target_value: g.target_value ?? '',
      current_value: g.current_value ?? 0,
      unit: g.unit ?? '',
      due_date: g.due_date ? g.due_date.slice(0, 10) : '',
      status: g.status,
    })
    setFormErr('')
    setModalOpen(true)
  }
  const save = async (e) => {
    e.preventDefault()
    if (!form.title.trim()) { setFormErr('Title is required.'); return }
    const tv = form.target_value === '' ? null : Number(form.target_value)
    if (tv != null && (!Number.isFinite(tv) || tv <= 0)) {
      setFormErr('Target must be a positive number.'); return
    }
    const cv = Number(form.current_value)
    if (!Number.isFinite(cv) || cv < 0) {
      setFormErr('Current progress must be a number ≥ 0.'); return
    }
    setFormErr('')
    setSaving(true)
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim() || null,
        category: form.category,
        timeframe: form.timeframe,
        target_value: tv,
        current_value: cv,
        unit: form.unit.trim() || null,
        due_date: form.due_date || null,
        status: form.status,
        completed_at:
          form.status === 'completed'
            ? editing?.completed_at ?? new Date().toISOString()
            : null,
      }
      if (editing) await db.updateGoal(editing.id, payload)
      else await db.createGoal(payload)
      setModalOpen(false)
      refresh()
    } catch (err) {
      setFormErr(err?.message || 'Could not save goal.')
    } finally {
      setSaving(false)
    }
  }
  const quickToggleComplete = async (g) => {
    try {
      const isDone = g.status === 'completed'
      await db.updateGoal(g.id, {
        status: isDone ? 'active' : 'completed',
        completed_at: isDone ? null : new Date().toISOString(),
      })
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not update goal.')
    }
  }
  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      await db.deleteGoal(confirmDelete.id)
      setConfirmDelete(null)
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not delete goal.')
      setConfirmDelete(null)
    }
  }

  if (loading) return <Loading label="Loading goals…" />

  if (error) {
    return (
      <div className="card p-6">
        <div className="flex items-start gap-3 text-red-700">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">Could not load goals</p>
            <p className="mt-1 text-sm text-gray-600">{error}</p>
          </div>
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Goals & progress</h2>
          <p className="text-sm text-gray-500">
            {counts.active} active · {counts.completed} completed
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button onClick={openCreate} className="btn-primary">
            <Plus className="h-4 w-4" /> Add goal
          </button>
        </div>
      </div>

      {/* 95% target live card */}
      <div className="card p-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-brand-600" />
              <h3 className="text-sm font-semibold text-gray-900">
                Main academic goal
              </h3>
            </div>
            <p className="mt-1 text-xs text-gray-500">
              {profile?.main_goal || 'Faculty Top 5'} · {target}% average target
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
              Current average
            </p>
            <p
              className={`mt-1 text-3xl font-semibold ${
                currentAvg == null
                  ? 'text-gray-900'
                  : currentAvg >= target
                    ? 'text-green-600'
                    : 'text-amber-600'
              }`}
            >
              {currentAvg != null ? `${currentAvg.toFixed(1)}%` : '—'}
            </p>
            {gapToTarget != null && (
              <p className="mt-1 text-xs text-gray-500">
                {gapToTarget > 0
                  ? `${gapToTarget.toFixed(1)}% to go`
                  : gapToTarget < 0
                    ? `${Math.abs(gapToTarget).toFixed(1)}% above target`
                    : 'On target'}
              </p>
            )}
          </div>
        </div>
        {currentAvg != null && (
          <div className="mt-4">
            <div className="h-2 overflow-hidden rounded-full bg-gray-100">
              <div
                className={`h-full rounded-full ${
                  currentAvg >= target
                    ? 'bg-green-500'
                    : currentAvg >= target - 10
                      ? 'bg-amber-500'
                      : 'bg-red-500'
                }`}
                style={{ width: `${Math.min(100, currentAvg)}%` }}
              />
            </div>
            <p className="mt-1 text-right text-xs text-gray-500">
              {currentAvg.toFixed(1)} / {target}%
            </p>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-gray-100 p-1 text-sm">
          {[
            { v: 'active', label: `Active (${counts.active})` },
            { v: 'completed', label: `Completed (${counts.completed})` },
            { v: 'paused', label: `Paused (${counts.paused})` },
            { v: 'all', label: `All (${counts.all})` },
          ].map(({ v, label }) => (
            <button
              key={v}
              onClick={() => setFilter(v)}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                filter === v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative">
          <select
            value={timeframeFilter}
            onChange={(e) => setTimeframeFilter(e.target.value)}
            className="input appearance-none pr-8 sm:w-48"
          >
            <option value="">All timeframes</option>
            {TIMEFRAMES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        </div>
      </div>

      {/* Goals list */}
      {filteredGoals.length === 0 ? (
        <EmptyState
          icon={Target}
          title={filter === 'active' ? 'No active goals' : 'No goals'}
          description="Set an annual, semester, monthly, weekly or daily goal to track your progress."
          action={
            <button onClick={openCreate} className="btn-primary">
              <Plus className="h-4 w-4" /> Add goal
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredGoals.map((g) => {
            const pct = g.target_value && g.target_value > 0
              ? Math.min(100, (Number(g.current_value) / Number(g.target_value)) * 100)
              : 0
            const isDone = g.status === 'completed'
            const due = g.due_date
            const overdue = due && !isDone && isOverdue(due)
            const statusTone = STATUSES.find((s) => s.value === g.status)?.tone ?? ''
            return (
              <div key={g.id} className={`card p-4 ${isDone ? 'bg-gray-50/60' : ''}`}>
                <div className="flex items-start gap-3">
                  <button
                    onClick={() => quickToggleComplete(g)}
                    className="mt-0.5 shrink-0 text-gray-400 hover:text-brand-600"
                  >
                    {isDone
                      ? <CheckCircle2 className="h-5 w-5 text-green-600" />
                      : <Circle className="h-5 w-5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className={`text-sm font-medium ${isDone ? 'text-gray-500 line-through' : 'text-gray-900'}`}>
                        {g.title}
                      </p>
                      <span className={`badge ${statusTone}`}>
                        {STATUSES.find((s) => s.value === g.status)?.label}
                      </span>
                      <span className="badge bg-gray-100 text-gray-600 capitalize">
                        {g.timeframe}
                      </span>
                      <span className="badge bg-brand-50 text-brand-700 capitalize">
                        {g.category}
                      </span>
                      {overdue && (
                        <span className="badge bg-red-100 text-red-700">
                          <Flag className="mr-1 h-3 w-3" /> Overdue
                        </span>
                      )}
                    </div>
                    {g.description && (
                      <p className="mt-1 text-xs text-gray-600">{g.description}</p>
                    )}
                    {g.target_value && (
                      <div className="mt-2 flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                          <div
                            className={`h-full rounded-full ${
                              isDone ? 'bg-green-500' : pct >= 75 ? 'bg-brand-500' : pct >= 40 ? 'bg-amber-500' : 'bg-red-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="shrink-0 text-xs text-gray-500 tabular-nums">
                          {Number(g.current_value).toFixed(1)}
                          {g.unit ? ` ${g.unit}` : ''} / {Number(g.target_value).toFixed(1)}
                          {g.unit ? ` ${g.unit}` : ''} ({Math.round(pct)}%)
                        </span>
                      </div>
                    )}
                    {due && (
                      <p className={`mt-1 text-xs ${overdue ? 'text-red-600' : 'text-gray-500'}`}>
                        Due {formatDate(due)} · {humanizeDueDate(due)}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => openEdit(g)}
                      className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                      aria-label="Edit"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setConfirmDelete(g)}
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
        title={editing ? 'Edit goal' : 'Add goal'}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary" disabled={saving}>
              <X className="h-4 w-4" /> Cancel
            </button>
            <button type="submit" form="goal-form" className="btn-primary" disabled={saving}>
              <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        <form id="goal-form" onSubmit={save} className="space-y-4">
          <div>
            <label className="label" htmlFor="g-title">Title</label>
            <input
              id="g-title"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className="input"
              placeholder="e.g. Finish all 4 Java projects above 90%"
              maxLength={120}
            />
          </div>

          <div>
            <label className="label" htmlFor="g-desc">Description</label>
            <textarea
              id="g-desc"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="input min-h-16"
              placeholder="Optional"
              maxLength={500}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="g-cat">Category</label>
              <div className="relative">
                <select
                  id="g-cat"
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="input appearance-none pr-8"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="g-time">Timeframe</label>
              <div className="relative">
                <select
                  id="g-time"
                  value={form.timeframe}
                  onChange={(e) => setForm((f) => ({ ...f, timeframe: e.target.value }))}
                  className="input appearance-none pr-8"
                >
                  {TIMEFRAMES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label" htmlFor="g-target">Target value</label>
              <input
                id="g-target"
                type="number"
                min={0}
                step="0.1"
                value={form.target_value}
                onChange={(e) => setForm((f) => ({ ...f, target_value: e.target.value }))}
                className="input"
                placeholder="e.g. 95"
              />
            </div>
            <div>
              <label className="label" htmlFor="g-current">Current</label>
              <input
                id="g-current"
                type="number"
                min={0}
                step="0.1"
                value={form.current_value}
                onChange={(e) => setForm((f) => ({ ...f, current_value: e.target.value }))}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="g-unit">Unit</label>
              <input
                id="g-unit"
                value={form.unit}
                onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                className="input"
                placeholder="% / h / tasks"
                maxLength={16}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="g-due">Due date</label>
              <input
                id="g-due"
                type="date"
                value={form.due_date}
                onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="g-status">Status</label>
              <div className="relative">
                <select
                  id="g-status"
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                  className="input appearance-none pr-8"
                >
                  {STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              </div>
            </div>
          </div>

          {formErr && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formErr}</span>
            </div>
          )}
        </form>
      </Modal>

      {/* Delete confirmation */}
      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Delete goal?"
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
          Delete{' '}
          <span className="font-medium text-gray-900">{confirmDelete?.title}</span>?
          This cannot be undone.
        </p>
      </Modal>
    </div>
  )
}