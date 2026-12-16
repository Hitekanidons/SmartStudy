import { useEffect, useState, useMemo, useCallback } from 'react'
import {
  GraduationCap, Plus, Pencil, Trash2, RefreshCw, AlertTriangle,
  Save, X, ChevronDown, Calendar, CheckCircle2, Circle,
  Clock, BookOpen, Flag,
} from 'lucide-react'
import * as db from '../lib/db'
import {
  formatDate, formatDateTime, humanizeDueDate, daysUntil,
} from '../utils/dates'
import Loading from '../components/Loading'
import EmptyState from '../components/EmptyState'
import Modal from '../components/Modal'

const EMPTY_EXAM = {
  module_id: '',
  exam_date: '',
  venue: '',
  duration_minutes: 120,
  notes: '',
}

const EMPTY_REV = {
  module_id: '',
  examination_id: '',
  topic: '',
  status: 'pending',
  priority: 'medium',
  notes: '',
}

const REV_STATUSES = [
  { value: 'pending',         label: 'Pending',         tone: 'bg-gray-100 text-gray-700' },
  { value: 'in_progress',     label: 'In progress',     tone: 'bg-blue-100 text-blue-700' },
  { value: 'completed',       label: 'Completed',       tone: 'bg-green-100 text-green-700' },
  { value: 'needs_revision',  label: 'Needs revision',  tone: 'bg-amber-100 text-amber-700' },
]

const REV_PRIORITIES = [
  { value: 'low',    label: 'Low',    tone: 'bg-gray-100 text-gray-600' },
  { value: 'medium', label: 'Medium', tone: 'bg-amber-100 text-amber-700' },
  { value: 'high',   label: 'High',   tone: 'bg-red-100 text-red-700' },
]

export default function Exams() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [modules, setModules] = useState([])
  const [exams, setExams] = useState([])
  const [revisions, setRevisions] = useState([])

  const [examModal, setExamModal] = useState(false)
  const [examEditing, setExamEditing] = useState(null)
  const [examForm, setExamForm] = useState(EMPTY_EXAM)
  const [examErr, setExamErr] = useState('')
  const [examSaving, setExamSaving] = useState(false)

  const [revModal, setRevModal] = useState(false)
  const [revEditing, setRevEditing] = useState(null)
  const [revForm, setRevForm] = useState(EMPTY_REV)
  const [revErr, setRevErr] = useState('')
  const [revSaving, setRevSaving] = useState(false)

  const [confirmDelete, setConfirmDelete] = useState(null)

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const [mods, ex, rv] = await Promise.all([
          db.listAllModules(),
          db.listExaminations(),
          db.listRevisionTasks(),
        ])
        if (!mounted) return
        setModules(mods ?? [])
        setExams(ex ?? [])
        setRevisions(rv ?? [])
      } catch (err) {
        if (mounted) setError(err?.message || 'Could not load exams.')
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

  const examMap = useMemo(() => {
    const m = new Map()
    for (const e of exams) m.set(e.id, e)
    return m
  }, [exams])

  // Per-module revision progress
  const revisionByModule = useMemo(() => {
    const out = new Map()
    for (const mod of modules) {
      const list = revisions.filter((r) => r.module_id === mod.id)
      const completed = list.filter((r) => r.status === 'completed').length
      out.set(mod.id, {
        total: list.length,
        completed,
        pct: list.length > 0 ? (completed / list.length) * 100 : 0,
      })
    }
    return out
  }, [modules, revisions])

  // CRUD – exam
  const openExamCreate = () => {
    setExamEditing(null)
    setExamForm({ ...EMPTY_EXAM, module_id: modules[0]?.id ?? '' })
    setExamErr('')
    setExamModal(true)
  }
  const openExamEdit = (e) => {
    setExamEditing(e)
    setExamForm({
      module_id: e.module_id,
      exam_date: e.exam_date ? e.exam_date.slice(0, 16) : '',
      venue: e.venue ?? '',
      duration_minutes: e.duration_minutes ?? 120,
      notes: e.notes ?? '',
    })
    setExamErr('')
    setExamModal(true)
  }
  const saveExam = async (e) => {
    e.preventDefault()
    if (!examForm.module_id) { setExamErr('Module is required.'); return }
    if (!examForm.exam_date) { setExamErr('Exam date is required.'); return }
    setExamErr('')
    setExamSaving(true)
    try {
      const payload = {
        module_id: examForm.module_id,
        exam_date: new Date(examForm.exam_date).toISOString(),
        venue: examForm.venue.trim() || null,
        duration_minutes: Number(examForm.duration_minutes) || null,
        notes: examForm.notes.trim() || null,
      }
      if (examEditing) await db.updateExamination(examEditing.id, payload)
      else await db.createExamination(payload)
      setExamModal(false)
      refresh()
    } catch (err) {
      setExamErr(err?.message || 'Could not save exam.')
    } finally {
      setExamSaving(false)
    }
  }

  // CRUD – revision
  const openRevCreate = (moduleId) => {
    setRevEditing(null)
    setRevForm({ ...EMPTY_REV, module_id: moduleId ?? modules[0]?.id ?? '' })
    setRevErr('')
    setRevModal(true)
  }
  const openRevEdit = (r) => {
    setRevEditing(r)
    setRevForm({
      module_id: r.module_id ?? '',
      examination_id: r.examination_id ?? '',
      topic: r.topic,
      status: r.status,
      priority: r.priority,
      notes: r.notes ?? '',
    })
    setRevErr('')
    setRevModal(true)
  }
  const saveRev = async (e) => {
    e.preventDefault()
    if (!revForm.topic.trim()) { setRevErr('Topic is required.'); return }
    setRevErr('')
    setRevSaving(true)
    try {
      const payload = {
        module_id: revForm.module_id || null,
        examination_id: revForm.examination_id || null,
        topic: revForm.topic.trim(),
        status: revForm.status,
        priority: revForm.priority,
        notes: revForm.notes.trim() || null,
        completed_at: revForm.status === 'completed' ? new Date().toISOString() : null,
      }
      if (revEditing) await db.updateRevisionTask(revEditing.id, payload)
      else await db.createRevisionTask(payload)
      setRevModal(false)
      refresh()
    } catch (err) {
      setRevErr(err?.message || 'Could not save revision task.')
    } finally {
      setRevSaving(false)
    }
  }
  const quickRevStatus = async (r, status) => {
    try {
      await db.updateRevisionTask(r.id, {
        status,
        completed_at: status === 'completed' ? new Date().toISOString() : null,
      })
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not update.')
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      if (confirmDelete.type === 'exam') await db.deleteExamination(confirmDelete.id)
      else await db.deleteRevisionTask(confirmDelete.id)
      setConfirmDelete(null)
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not delete.')
      setConfirmDelete(null)
    }
  }

  if (loading) return <Loading label="Loading exams…" />

  if (error) {
    return (
      <div className="card p-6">
        <div className="flex items-start gap-3 text-red-700">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">Could not load exams</p>
            <p className="mt-1 text-sm text-gray-600">{error}</p>
          </div>
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      </div>
    )
  }

  if (modules.length === 0) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="No modules yet"
        description="Add modules first, then schedule exams and revision here."
      />
    )
  }

  const upcomingExams = exams
    .filter((e) => daysUntil(e.exam_date) >= 0)
    .sort((a, b) => new Date(a.exam_date) - new Date(b.exam_date))

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Exams & revision</h2>
          <p className="text-sm text-gray-500">
            {exams.length} exam{exams.length === 1 ? '' : 's'} ·{' '}
            {revisions.length} revision topic{revisions.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button onClick={() => openRevCreate()} className="btn-secondary">
            <Plus className="h-4 w-4" /> Revision topic
          </button>
          <button onClick={openExamCreate} className="btn-primary">
            <Plus className="h-4 w-4" /> Add exam
          </button>
        </div>
      </div>

      {/* Exam timetable */}
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-900">Exam timetable</h3>
          <span className="text-xs text-gray-500">
            {upcomingExams.length} upcoming
          </span>
        </div>

        {exams.length === 0 ? (
          <EmptyState
            icon={GraduationCap}
            title="No exams scheduled"
            description="Add each exam with its date, venue and duration."
            action={
              <button onClick={openExamCreate} className="btn-primary">
                <Plus className="h-4 w-4" /> Add exam
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                  <th className="py-2 pr-3">Module</th>
                  <th className="py-2 pr-3">When</th>
                  <th className="py-2 pr-3">Venue</th>
                  <th className="py-2 pr-3 text-right">Duration</th>
                  <th className="py-2 pr-3"></th>
                </tr>
              </thead>
              <tbody>
                {[...exams]
                  .sort((a, b) => new Date(a.exam_date) - new Date(b.exam_date))
                  .map((e) => {
                    const mod = moduleMap.get(e.module_id)
                    const days = daysUntil(e.exam_date)
                    const tone =
                      days < 0
                        ? 'text-gray-400'
                        : days <= 7
                          ? 'text-red-600'
                          : days <= 21
                            ? 'text-amber-600'
                            : 'text-gray-700'
                    return (
                      <tr key={e.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50/60">
                        <td className="py-2 pr-3">
                          {mod && (
                            <span
                              className="badge"
                              style={{ backgroundColor: `${mod.color}20`, color: mod.color }}
                            >
                              {mod.code}
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3 text-gray-900">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5 text-gray-400" />
                            {formatDateTime(e.exam_date)}
                          </div>
                          <p className={`mt-0.5 text-xs ${tone}`}>
                            {days < 0 ? formatDate(e.exam_date) : humanizeDueDate(e.exam_date)}
                          </p>
                        </td>
                        <td className="py-2 pr-3 text-gray-700">{e.venue || '—'}</td>
                        <td className="py-2 pr-3 text-right text-gray-700">
                          {e.duration_minutes
                            ? `${e.duration_minutes} min`
                            : '—'}
                        </td>
                        <td className="py-2">
                          <div className="flex justify-end gap-1">
                            <button
                              onClick={() => openExamEdit(e)}
                              className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                              aria-label="Edit"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => setConfirmDelete({ type: 'exam', id: e.id, title: moduleMap.get(e.module_id)?.name ?? 'exam' })}
                              className="rounded-md p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-600"
                              aria-label="Delete"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Revision progress per module */}
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-900">Revision progress by module</h3>
        </div>
        <div className="space-y-3">
          {modules.map((mod) => {
            const rp = revisionByModule.get(mod.id) ?? { total: 0, completed: 0, pct: 0 }
            return (
              <div key={mod.id} className="flex items-center gap-3">
                <div className="w-20 shrink-0">
                  <span className="badge" style={{ backgroundColor: `${mod.color}20`, color: mod.color }}>
                    {mod.code}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex justify-between text-xs text-gray-500">
                    <span className="truncate">{mod.name}</span>
                    <span className="shrink-0">
                      {rp.completed}/{rp.total} completed
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                    <div
                      className="h-full rounded-full bg-brand-500"
                      style={{ width: `${rp.pct}%` }}
                    />
                  </div>
                </div>
                <button
                  onClick={() => openRevCreate(mod.id)}
                  className="shrink-0 rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                  aria-label="Add topic"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {/* Revision tasks */}
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-900">Revision topics</h3>
          <span className="text-xs text-gray-500">{revisions.length} topic{revisions.length === 1 ? '' : 's'}</span>
        </div>

        {revisions.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No revision topics yet"
            description="Add topics per module to build a checklist. Mark them off as you revise."
            action={
              <button onClick={() => openRevCreate()} className="btn-primary">
                <Plus className="h-4 w-4" /> Add topic
              </button>
            }
          />
        ) : (
          <div className="space-y-2">
            {revisions
              .slice()
              .sort((a, b) => {
                const order = { high: 0, medium: 1, low: 2 }
                const pa = order[a.priority] ?? 99
                const pb = order[b.priority] ?? 99
                if (pa !== pb) return pa - pb
                return (a.status === 'completed' ? 1 : 0) - (b.status === 'completed' ? 1 : 0)
              })
              .map((r) => {
                const mod = moduleMap.get(r.module_id)
                const statusTone = REV_STATUSES.find((s) => s.value === r.status)?.tone ?? ''
                const prioTone = REV_PRIORITIES.find((p) => p.value === r.priority)?.tone ?? ''
                const done = r.status === 'completed'
                return (
                  <div key={r.id} className={`card p-3 ${done ? 'bg-gray-50/60' : ''}`}>
                    <div className="flex items-start gap-3">
                      <button
                        onClick={() => quickRevStatus(r, done ? 'pending' : 'completed')}
                        className="mt-0.5 shrink-0 text-gray-400 hover:text-brand-600"
                      >
                        {done
                          ? <CheckCircle2 className="h-5 w-5 text-green-600" />
                          : <Circle className="h-5 w-5" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className={`text-sm font-medium ${done ? 'text-gray-500 line-through' : 'text-gray-900'}`}>
                            {r.topic}
                          </p>
                          <span className={`badge ${statusTone}`}>
                            {REV_STATUSES.find((s) => s.value === r.status)?.label}
                          </span>
                          <span className={`badge ${prioTone}`}>
                            <Flag className="mr-1 h-3 w-3" />
                            {REV_PRIORITIES.find((p) => p.value === r.priority)?.label}
                          </span>
                          {mod && (
                            <span className="badge" style={{ backgroundColor: `${mod.color}20`, color: mod.color }}>
                              {mod.code}
                            </span>
                          )}
                        </div>
                        {r.examination_id && examMap.get(r.examination_id) && (
                          <p className="mt-1 text-xs text-gray-500">
                            Linked exam: {formatDateTime(examMap.get(r.examination_id).exam_date)}
                          </p>
                        )}
                        {r.notes && <p className="mt-1 text-xs text-gray-600">{r.notes}</p>}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          onClick={() => openRevEdit(r)}
                          className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                          aria-label="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setConfirmDelete({ type: 'revision', id: r.id, title: r.topic })}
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
      </div>

      {/* Exam modal */}
      <Modal
        open={examModal}
        onClose={() => setExamModal(false)}
        title={examEditing ? 'Edit exam' : 'Add exam'}
        footer={
          <>
            <button type="button" onClick={() => setExamModal(false)} className="btn-secondary" disabled={examSaving}>
              <X className="h-4 w-4" /> Cancel
            </button>
            <button type="submit" form="exam-form" className="btn-primary" disabled={examSaving}>
              <Save className="h-4 w-4" /> {examSaving ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        <form id="exam-form" onSubmit={saveExam} className="space-y-4">
          <div>
            <label className="label" htmlFor="e-module">Module</label>
            <div className="relative">
              <select
                id="e-module"
                value={examForm.module_id}
                onChange={(e) => setExamForm((f) => ({ ...f, module_id: e.target.value }))}
                className="input appearance-none pr-8"
              >
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>{m.code} — {m.name}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="e-date">Exam date & time</label>
            <input
              id="e-date"
              type="datetime-local"
              value={examForm.exam_date}
              onChange={(e) => setExamForm((f) => ({ ...f, exam_date: e.target.value }))}
              className="input"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="e-venue">Venue</label>
              <input
                id="e-venue"
                value={examForm.venue}
                onChange={(e) => setExamForm((f) => ({ ...f, venue: e.target.value }))}
                className="input"
                placeholder="Optional"
                maxLength={80}
              />
            </div>
            <div>
              <label className="label" htmlFor="e-duration">Duration (min)</label>
              <input
                id="e-duration"
                type="number"
                min={1}
                value={examForm.duration_minutes}
                onChange={(e) => setExamForm((f) => ({ ...f, duration_minutes: e.target.value }))}
                className="input"
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="e-notes">Notes</label>
            <textarea
              id="e-notes"
              value={examForm.notes}
              onChange={(e) => setExamForm((f) => ({ ...f, notes: e.target.value }))}
              className="input min-h-16"
              placeholder="Optional"
              maxLength={500}
            />
          </div>
          {examErr && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{examErr}</span>
            </div>
          )}
        </form>
      </Modal>

      {/* Revision modal */}
      <Modal
        open={revModal}
        onClose={() => setRevModal(false)}
        title={revEditing ? 'Edit revision topic' : 'Add revision topic'}
        footer={
          <>
            <button type="button" onClick={() => setRevModal(false)} className="btn-secondary" disabled={revSaving}>
              <X className="h-4 w-4" /> Cancel
            </button>
            <button type="submit" form="rev-form" className="btn-primary" disabled={revSaving}>
              <Save className="h-4 w-4" /> {revSaving ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        <form id="rev-form" onSubmit={saveRev} className="space-y-4">
          <div>
            <label className="label" htmlFor="r-topic">Topic</label>
            <input
              id="r-topic"
              value={revForm.topic}
              onChange={(e) => setRevForm((f) => ({ ...f, topic: e.target.value }))}
              className="input"
              placeholder="e.g. Recursion, Linked Lists, Big O"
              maxLength={120}
            />
          </div>
          <div>
            <label className="label" htmlFor="r-module">Module</label>
            <div className="relative">
              <select
                id="r-module"
                value={revForm.module_id}
                onChange={(e) => setRevForm((f) => ({ ...f, module_id: e.target.value }))}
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
            <label className="label" htmlFor="r-exam">Linked exam</label>
            <div className="relative">
              <select
                id="r-exam"
                value={revForm.examination_id}
                onChange={(e) => setRevForm((f) => ({ ...f, examination_id: e.target.value }))}
                className="input appearance-none pr-8"
              >
                <option value="">None</option>
                {exams.map((e) => (
                  <option key={e.id} value={e.id}>
                    {moduleMap.get(e.module_id)?.code} · {formatDate(e.exam_date)}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="r-status">Status</label>
              <div className="relative">
                <select
                  id="r-status"
                  value={revForm.status}
                  onChange={(e) => setRevForm((f) => ({ ...f, status: e.target.value }))}
                  className="input appearance-none pr-8"
                >
                  {REV_STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="r-priority">Priority</label>
              <div className="relative">
                <select
                  id="r-priority"
                  value={revForm.priority}
                  onChange={(e) => setRevForm((f) => ({ ...f, priority: e.target.value }))}
                  className="input appearance-none pr-8"
                >
                  {REV_PRIORITIES.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              </div>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="r-notes">Notes</label>
            <textarea
              id="r-notes"
              value={revForm.notes}
              onChange={(e) => setRevForm((f) => ({ ...f, notes: e.target.value }))}
              className="input min-h-16"
              placeholder="Optional"
              maxLength={500}
            />
          </div>
          {revErr && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{revErr}</span>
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