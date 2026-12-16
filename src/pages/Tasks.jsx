import { useEffect, useState, useMemo, useCallback } from 'react'
import {
  ListChecks, Plus, Pencil, Trash2, RefreshCw, AlertTriangle,
  Save, X, ChevronDown, Calendar, Flag, CheckCircle2, Circle,
  Clock,
} from 'lucide-react'
import * as db from '../lib/db'
import {
  formatDate, humanizeDueDate, isOverdue, isToday, daysUntil,
} from '../utils/dates'
import Loading from '../components/Loading'
import EmptyState from '../components/EmptyState'
import Modal from '../components/Modal'

const STATUSES = [
  { value: 'not_started', label: 'Not started', tone: 'bg-gray-100 text-gray-700' },
  { value: 'in_progress', label: 'In progress', tone: 'bg-blue-100 text-blue-700' },
  { value: 'completed',   label: 'Completed',   tone: 'bg-green-100 text-green-700' },
  { value: 'submitted',   label: 'Submitted',   tone: 'bg-purple-100 text-purple-700' },
  { value: 'graded',      label: 'Graded',      tone: 'bg-emerald-100 text-emerald-700' },
]

const PRIORITIES = [
  { value: 'low',    label: 'Low',    tone: 'bg-gray-100 text-gray-600' },
  { value: 'medium', label: 'Medium', tone: 'bg-amber-100 text-amber-700' },
  { value: 'high',   label: 'High',   tone: 'bg-orange-100 text-orange-700' },
  { value: 'urgent', label: 'Urgent', tone: 'bg-red-100 text-red-700' },
]

const EMPTY_ASSIGN = {
  module_id: '',
  title: '',
  description: '',
  status: 'not_started',
  priority: 'medium',
  due_date: '',
  progress: 0,
}

const EMPTY_TASK = {
  title: '',
  description: '',
  priority: 'medium',
  timeframe: 'daily',
  due_date: '',
}

const TERMINAL = ['completed', 'submitted', 'graded']

export default function Tasks() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [modules, setModules] = useState([])
  const [assignments, setAssignments] = useState([])
  const [tasks, setTasks] = useState([])

  const [tab, setTab] = useState('assignments')
  const [filter, setFilter] = useState('active') // active | all | done

  // Assignment modal
  const [assignModal, setAssignModal] = useState(false)
  const [assignEditing, setAssignEditing] = useState(null)
  const [assignForm, setAssignForm] = useState(EMPTY_ASSIGN)
  const [assignErr, setAssignErr] = useState('')
  const [assignSaving, setAssignSaving] = useState(false)

  // Personal task modal
  const [taskModal, setTaskModal] = useState(false)
  const [taskEditing, setTaskEditing] = useState(null)
  const [taskForm, setTaskForm] = useState(EMPTY_TASK)
  const [taskErr, setTaskErr] = useState('')
  const [taskSaving, setTaskSaving] = useState(false)

  const [confirmDelete, setConfirmDelete] = useState(null) // { type, id, title }

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const [mods, asg, ts] = await Promise.all([
          db.listAllModules(),
          db.listAssignments(),
          db.listPersonalTasks(),
        ])
        if (!mounted) return
        setModules(mods ?? [])
        setAssignments(asg ?? [])
        setTasks(ts ?? [])
      } catch (err) {
        if (mounted) setError(err?.message || 'Could not load tasks.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => {
      mounted = false
    }
  }, [refreshKey])

  const moduleMap = useMemo(() => {
    const m = new Map()
    for (const mod of modules) m.set(mod.id, mod)
    return m
  }, [modules])

  const filteredAssignments = useMemo(() => {
    let list = assignments
    if (filter === 'active') list = list.filter((a) => !TERMINAL.includes(a.status))
    if (filter === 'done')   list = list.filter((a) =>  TERMINAL.includes(a.status))
    return [...list].sort((a, b) => {
      const da = a.due_date ? new Date(a.due_date).getTime() : Infinity
      const db_ = b.due_date ? new Date(b.due_date).getTime() : Infinity
      return da - db_
    })
  }, [assignments, filter])

  const filteredTasks = useMemo(() => {
    let list = tasks
    if (filter === 'active') list = list.filter((t) => t.status !== 'completed')
    if (filter === 'done')   list = list.filter((t) => t.status === 'completed')
    return list
  }, [tasks, filter])

  // Assignment CRUD
  const openAssignCreate = () => {
    setAssignEditing(null)
    setAssignForm({ ...EMPTY_ASSIGN, module_id: modules[0]?.id ?? '' })
    setAssignErr('')
    setAssignModal(true)
  }
  const openAssignEdit = (a) => {
    setAssignEditing(a)
    setAssignForm({
      module_id: a.module_id ?? '',
      title: a.title,
      description: a.description ?? '',
      status: a.status,
      priority: a.priority,
      due_date: a.due_date ? a.due_date.slice(0, 10) : '',
      progress: a.progress ?? 0,
    })
    setAssignErr('')
    setAssignModal(true)
  }
  const saveAssign = async (e) => {
    e.preventDefault()
    if (!assignForm.title.trim()) { setAssignErr('Title is required.'); return }
    const prog = Number(assignForm.progress)
    if (!Number.isFinite(prog) || prog < 0 || prog > 100) {
      setAssignErr('Progress must be between 0 and 100.'); return
    }
    setAssignErr('')
    setAssignSaving(true)
    try {
      const payload = {
        module_id: assignForm.module_id || null,
        title: assignForm.title.trim(),
        description: assignForm.description.trim() || null,
        status: assignForm.status,
        priority: assignForm.priority,
        due_date: assignForm.due_date ? new Date(assignForm.due_date).toISOString() : null,
        progress: prog,
      }
      if (assignEditing) await db.updateAssignment(assignEditing.id, payload)
      else await db.createAssignment(payload)
      setAssignModal(false)
      refresh()
    } catch (err) {
      setAssignErr(err?.message || 'Could not save assignment.')
    } finally {
      setAssignSaving(false)
    }
  }
  const quickAssignStatus = async (a, status) => {
    try {
      const patch = { status }
      if (status === 'submitted') patch.submitted_at = new Date().toISOString()
      if (status === 'graded') patch.graded_at = new Date().toISOString()
      if (status === 'completed') patch.progress = 100
      await db.updateAssignment(a.id, patch)
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not update.')
    }
  }

  // Personal task CRUD
  const openTaskCreate = () => {
    setTaskEditing(null)
    setTaskForm({ ...EMPTY_TASK })
    setTaskErr('')
    setTaskModal(true)
  }
  const openTaskEdit = (t) => {
    setTaskEditing(t)
    setTaskForm({
      title: t.title,
      description: t.description ?? '',
      priority: t.priority,
      timeframe: t.timeframe,
      due_date: t.due_date ? t.due_date.slice(0, 10) : '',
    })
    setTaskErr('')
    setTaskModal(true)
  }
  const saveTask = async (e) => {
    e.preventDefault()
    if (!taskForm.title.trim()) { setTaskErr('Title is required.'); return }
    setTaskErr('')
    setTaskSaving(true)
    try {
      const payload = {
        title: taskForm.title.trim(),
        description: taskForm.description.trim() || null,
        priority: taskForm.priority,
        timeframe: taskForm.timeframe,
        due_date: taskForm.due_date || null,
      }
      if (taskEditing) await db.updatePersonalTask(taskEditing.id, payload)
      else await db.createPersonalTask(payload)
      setTaskModal(false)
      refresh()
    } catch (err) {
      setTaskErr(err?.message || 'Could not save task.')
    } finally {
      setTaskSaving(false)
    }
  }
  const toggleTaskComplete = async (t) => {
    try {
      const isDone = t.status === 'completed'
      await db.updatePersonalTask(t.id, {
        status: isDone ? 'pending' : 'completed',
        completed_at: isDone ? null : new Date().toISOString(),
      })
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not update task.')
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      if (confirmDelete.type === 'assignment') await db.deleteAssignment(confirmDelete.id)
      else await db.deletePersonalTask(confirmDelete.id)
      setConfirmDelete(null)
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not delete.')
      setConfirmDelete(null)
    }
  }

  if (loading) return <Loading label="Loading tasks…" />

  if (error) {
    return (
      <div className="card p-6">
        <div className="flex items-start gap-3 text-red-700">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">Could not load tasks</p>
            <p className="mt-1 text-sm text-gray-600">{error}</p>
          </div>
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      </div>
    )
  }

  const overdueCount = assignments.filter(
    (a) => a.due_date && !TERMINAL.includes(a.status) && isOverdue(a.due_date)
  ).length

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Tasks</h2>
          <p className="text-sm text-gray-500">
            {overdueCount > 0
              ? `${overdueCount} overdue assignment${overdueCount === 1 ? '' : 's'}`
              : 'Assignments and personal to-dos in one place'}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            onClick={tab === 'assignments' ? openAssignCreate : openTaskCreate}
            className="btn-primary"
          >
            <Plus className="h-4 w-4" />
            {tab === 'assignments' ? 'Add assignment' : 'Add task'}
          </button>
        </div>
      </div>

      {/* Tabs + filter */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 rounded-lg bg-gray-100 p-1 text-sm">
          {[
            { v: 'assignments', label: `Assignments (${assignments.length})` },
            { v: 'personal',    label: `Personal (${tasks.length})` },
          ].map(({ v, label }) => (
            <button
              key={v}
              onClick={() => setTab(v)}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                tab === v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 text-sm">
          {['active', 'all', 'done'].map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded-md px-3 py-1.5 font-medium capitalize transition ${
                filter === f ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Assignments */}
      {tab === 'assignments' && (
        <>
          {filteredAssignments.length === 0 ? (
            <EmptyState
              icon={ListChecks}
              title={filter === 'done' ? 'No completed assignments yet' : 'No assignments'}
              description="Add an assignment to track it through submission and grading."
              action={
                <button onClick={openAssignCreate} className="btn-primary">
                  <Plus className="h-4 w-4" /> Add assignment
                </button>
              }
            />
          ) : (
            <div className="space-y-2">
              {filteredAssignments.map((a) => {
                const mod = moduleMap.get(a.module_id)
                const overdue = a.due_date && !TERMINAL.includes(a.status) && isOverdue(a.due_date)
                const dueTone = overdue ? 'text-red-600' : isToday(a.due_date) ? 'text-amber-600' : 'text-gray-500'
                const statusTone = STATUSES.find((s) => s.value === a.status)?.tone ?? ''
                const prioTone = PRIORITIES.find((p) => p.value === a.priority)?.tone ?? ''
                return (
                  <div key={a.id} className="card p-3">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-gray-900">{a.title}</p>
                          <span className={`badge ${statusTone}`}>
                            {STATUSES.find((s) => s.value === a.status)?.label}
                          </span>
                          <span className={`badge ${prioTone}`}>
                            <Flag className="mr-1 h-3 w-3" />
                            {PRIORITIES.find((p) => p.value === a.priority)?.label}
                          </span>
                          {mod && (
                            <span className="badge" style={{ backgroundColor: `${mod.color}20`, color: mod.color }}>
                              {mod.code}
                            </span>
                          )}
                        </div>
                        {a.description && (
                          <p className="mt-1 text-xs text-gray-600 line-clamp-2">{a.description}</p>
                        )}
                        <p className={`mt-1 flex items-center gap-1 text-xs ${dueTone}`}>
                          <Calendar className="h-3 w-3" />
                          {a.due_date ? humanizeDueDate(a.due_date) : 'No due date'}
                        </p>
                        {a.progress > 0 && a.progress < 100 && (
                          <div className="mt-2 flex items-center gap-2">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                              <div className="h-full rounded-full bg-brand-500" style={{ width: `${a.progress}%` }} />
                            </div>
                            <span className="text-[11px] text-gray-500">{a.progress}%</span>
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <div className="flex gap-1">
                          <button
                            onClick={() => openAssignEdit(a)}
                            className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                            aria-label="Edit"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => setConfirmDelete({ type: 'assignment', id: a.id, title: a.title })}
                            className="rounded-md p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-600"
                            aria-label="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                        {a.status === 'not_started' && (
                          <button
                            onClick={() => quickAssignStatus(a, 'in_progress')}
                            className="text-xs font-medium text-brand-600 hover:text-brand-700"
                          >
                            Start →
                          </button>
                        )}
                        {a.status === 'in_progress' && (
                          <button
                            onClick={() => quickAssignStatus(a, 'submitted')}
                            className="text-xs font-medium text-purple-600 hover:text-purple-700"
                          >
                            Mark submitted →
                          </button>
                        )}
                        {a.status === 'submitted' && (
                          <button
                            onClick={() => quickAssignStatus(a, 'graded')}
                            className="text-xs font-medium text-emerald-600 hover:text-emerald-700"
                          >
                            Mark graded →
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}

      {/* Personal tasks */}
      {tab === 'personal' && (
        <>
          {filteredTasks.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title={filter === 'done' ? 'No completed tasks' : 'No personal tasks'}
              description="Add daily or weekly to-dos separate from academic assignments."
              action={
                <button onClick={openTaskCreate} className="btn-primary">
                  <Plus className="h-4 w-4" /> Add task
                </button>
              }
            />
          ) : (
            <div className="space-y-2">
              {filteredTasks.map((t) => {
                const isDone = t.status === 'completed'
                const prioTone = PRIORITIES.find((p) => p.value === t.priority)?.tone ?? ''
                return (
                  <div key={t.id} className={`card p-3 ${isDone ? 'bg-gray-50/60' : ''}`}>
                    <div className="flex items-start gap-3">
                      <button
                        onClick={() => toggleTaskComplete(t)}
                        className="mt-0.5 shrink-0 text-gray-400 hover:text-brand-600"
                      >
                        {isDone
                          ? <CheckCircle2 className="h-5 w-5 text-green-600" />
                          : <Circle className="h-5 w-5" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className={`text-sm font-medium ${isDone ? 'text-gray-500 line-through' : 'text-gray-900'}`}>
                            {t.title}
                          </p>
                          <span className={`badge ${prioTone}`}>
                            <Flag className="mr-1 h-3 w-3" />
                            {PRIORITIES.find((p) => p.value === t.priority)?.label}
                          </span>
                          <span className="badge bg-gray-100 text-gray-600 capitalize">
                            {t.timeframe}
                          </span>
                        </div>
                        {t.description && (
                          <p className="mt-1 text-xs text-gray-600">{t.description}</p>
                        )}
                        {t.due_date && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-gray-500">
                            <Calendar className="h-3 w-3" /> {formatDate(t.due_date)}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          onClick={() => openTaskEdit(t)}
                          className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                          aria-label="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setConfirmDelete({ type: 'task', id: t.id, title: t.title })}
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
        </>
      )}

      {/* Assignment modal */}
      <Modal
        open={assignModal}
        onClose={() => setAssignModal(false)}
        title={assignEditing ? 'Edit assignment' : 'Add assignment'}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setAssignModal(false)} className="btn-secondary" disabled={assignSaving}>
              <X className="h-4 w-4" /> Cancel
            </button>
            <button type="submit" form="assign-form" className="btn-primary" disabled={assignSaving}>
              <Save className="h-4 w-4" /> {assignSaving ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        <form id="assign-form" onSubmit={saveAssign} className="space-y-4">
          <div>
            <label className="label" htmlFor="as-title">Title</label>
            <input
              id="as-title"
              value={assignForm.title}
              onChange={(e) => setAssignForm((f) => ({ ...f, title: e.target.value }))}
              className="input"
              placeholder="e.g. Assignment 2 — Java objects"
              maxLength={120}
            />
          </div>

          <div>
            <label className="label" htmlFor="as-module">Module</label>
            <div className="relative">
              <select
                id="as-module"
                value={assignForm.module_id}
                onChange={(e) => setAssignForm((f) => ({ ...f, module_id: e.target.value }))}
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="as-status">Status</label>
              <div className="relative">
                <select
                  id="as-status"
                  value={assignForm.status}
                  onChange={(e) => setAssignForm((f) => ({ ...f, status: e.target.value }))}
                  className="input appearance-none pr-8"
                >
                  {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="as-priority">Priority</label>
              <div className="relative">
                <select
                  id="as-priority"
                  value={assignForm.priority}
                  onChange={(e) => setAssignForm((f) => ({ ...f, priority: e.target.value }))}
                  className="input appearance-none pr-8"
                >
                  {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="as-due">Due date</label>
              <input
                id="as-due"
                type="date"
                value={assignForm.due_date}
                onChange={(e) => setAssignForm((f) => ({ ...f, due_date: e.target.value }))}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="as-progress">Progress ({assignForm.progress}%)</label>
              <input
                id="as-progress"
                type="range"
                min={0}
                max={100}
                step={5}
                value={assignForm.progress}
                onChange={(e) => setAssignForm((f) => ({ ...f, progress: Number(e.target.value) }))}
                className="w-full"
              />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="as-desc">Description</label>
            <textarea
              id="as-desc"
              value={assignForm.description}
              onChange={(e) => setAssignForm((f) => ({ ...f, description: e.target.value }))}
              className="input min-h-20"
              placeholder="Optional"
              maxLength={1000}
            />
          </div>

          {assignErr && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{assignErr}</span>
            </div>
          )}
        </form>
      </Modal>

      {/* Task modal */}
      <Modal
        open={taskModal}
        onClose={() => setTaskModal(false)}
        title={taskEditing ? 'Edit task' : 'Add task'}
        footer={
          <>
            <button type="button" onClick={() => setTaskModal(false)} className="btn-secondary" disabled={taskSaving}>
              <X className="h-4 w-4" /> Cancel
            </button>
            <button type="submit" form="task-form" className="btn-primary" disabled={taskSaving}>
              <Save className="h-4 w-4" /> {taskSaving ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        <form id="task-form" onSubmit={saveTask} className="space-y-4">
          <div>
            <label className="label" htmlFor="t-title">Title</label>
            <input
              id="t-title"
              value={taskForm.title}
              onChange={(e) => setTaskForm((f) => ({ ...f, title: e.target.value }))}
              className="input"
              maxLength={120}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="t-priority">Priority</label>
              <div className="relative">
                <select
                  id="t-priority"
                  value={taskForm.priority}
                  onChange={(e) => setTaskForm((f) => ({ ...f, priority: e.target.value }))}
                  className="input appearance-none pr-8"
                >
                  {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="t-timeframe">Timeframe</label>
              <div className="relative">
                <select
                  id="t-timeframe"
                  value={taskForm.timeframe}
                  onChange={(e) => setTaskForm((f) => ({ ...f, timeframe: e.target.value }))}
                  className="input appearance-none pr-8"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              </div>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="t-due">Due date</label>
            <input
              id="t-due"
              type="date"
              value={taskForm.due_date}
              onChange={(e) => setTaskForm((f) => ({ ...f, due_date: e.target.value }))}
              className="input"
            />
          </div>

          <div>
            <label className="label" htmlFor="t-desc">Description</label>
            <textarea
              id="t-desc"
              value={taskForm.description}
              onChange={(e) => setTaskForm((f) => ({ ...f, description: e.target.value }))}
              className="input min-h-16"
              placeholder="Optional"
              maxLength={500}
            />
          </div>

          {taskErr && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{taskErr}</span>
            </div>
          )}
        </form>
      </Modal>

      {/* Delete confirmation */}
      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Delete item?"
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