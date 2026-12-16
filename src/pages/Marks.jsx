import { useEffect, useState, useMemo, useCallback } from 'react'
import {
  Calculator, Plus, Pencil, Trash2, RefreshCw, AlertTriangle,
  Save, X, ChevronDown, Info, Target, Sparkles, CheckCircle2,
  TrendingUp,
} from 'lucide-react'
import * as db from '../lib/db'
import {
  moduleMarkSummary, assessmentPercent, whatIfModuleMark,
  marksNeededForTarget, unweightedAverage, creditWeightedAverage,
  highestLowest,
} from '../utils/calc'
import { formatDate } from '../utils/dates'
import Loading from '../components/Loading'
import EmptyState from '../components/EmptyState'
import Modal from '../components/Modal'

const TYPES = [
  { value: 'assignment', label: 'Assignment' },
  { value: 'test',       label: 'Test' },
  { value: 'practical',  label: 'Practical' },
  { value: 'project',    label: 'Project' },
  { value: 'exam',       label: 'Exam' },
  { value: 'other',      label: 'Other' },
]

const EMPTY_FORM = {
  title: '',
  type: 'assignment',
  weighting: 10,
  mark_obtained: '',
  max_mark: '',
  due_date: '',
  notes: '',
}

export default function Marks() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [profile, setProfile] = useState(null)
  const [modules, setModules] = useState([])
  const [assessments, setAssessments] = useState([])
  const [selectedModuleId, setSelectedModuleId] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(null)

  // What-if state
  const [whatIfOpen, setWhatIfOpen] = useState(false)
  const [whatIfValues, setWhatIfValues] = useState({}) // { assessmentId: percent }

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const [p, mods, ass] = await Promise.all([
          db.getProfile(),
          db.listAllModules(),
          db.listAllAssessments(),
        ])
        if (!mounted) return
        setProfile(p)
        setModules(mods ?? [])
        setAssessments(ass ?? [])
        setSelectedModuleId((prev) => {
          if (prev) return prev
          return mods?.[0]?.id ?? ''
        })
      } catch (err) {
        if (mounted) setError(err?.message || 'Could not load marks.')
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

  const selectedModule = useMemo(
    () => modules.find((m) => m.id === selectedModuleId) ?? null,
    [modules, selectedModuleId]
  )

  const moduleAssessments = useMemo(
    () =>
      assessments
        .filter((a) => a.module_id === selectedModuleId)
        .sort((a, b) => {
          const da = a.due_date ? new Date(a.due_date).getTime() : Infinity
          const db_ = b.due_date ? new Date(b.due_date).getTime() : Infinity
          return da - db_
        }),
    [assessments, selectedModuleId]
  )

  const summary = useMemo(
    () => moduleMarkSummary(moduleAssessments),
    [moduleAssessments]
  )

  // What-if result (only when popover is open)
  const whatIfSummary = useMemo(() => {
    if (!whatIfOpen) return null
    const overrides = {}
    for (const [id, val] of Object.entries(whatIfValues)) {
      if (val === '' || val == null) continue
      const n = Number(val)
      if (Number.isFinite(n) && n >= 0 && n <= 100) overrides[id] = n
    }
    return whatIfModuleMark(moduleAssessments, overrides)
  }, [whatIfOpen, whatIfValues, moduleAssessments])

  const needed = useMemo(() => {
    if (!selectedModule) return null
    return marksNeededForTarget(moduleAssessments, target)
  }, [moduleAssessments, target, selectedModule])

  // Overall averages (across all modules)
  const overall = useMemo(() => {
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
      entries.push({ module: m, mark, isFinal: s.isFinal })
    }
    const valid = entries.filter((e) => e.mark != null)
    const avg = unweightedAverage(valid.map((e) => ({ mark: e.mark })))
    const cwa = creditWeightedAverage(
      valid.map((e) => ({ mark: e.mark, credits: e.module.credits }))
    )
    const hl = highestLowest(valid.map((e) => ({ module: e.module, mark: e.mark })))
    return { avg, cwa, highest: hl.highest, lowest: hl.lowest, count: valid.length }
  }, [modules, assessments])

  // -- CRUD --------------------------------------------------------------

  const openCreate = () => {
    if (!selectedModuleId) return
    setEditing(null)
    setForm({ ...EMPTY_FORM })
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (a) => {
    setEditing(a)
    setForm({
      title: a.title,
      type: a.type,
      weighting: a.weighting,
      mark_obtained: a.mark_obtained ?? '',
      max_mark: a.max_mark ?? '',
      due_date: a.due_date ? a.due_date.slice(0, 10) : '',
      notes: a.notes ?? '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const validate = () => {
    if (!form.title.trim()) return 'Title is required.'
    const w = Number(form.weighting)
    if (!Number.isFinite(w) || w < 0 || w > 100) {
      return 'Weighting must be between 0 and 100.'
    }
    const hasObtained = form.mark_obtained !== '' && form.mark_obtained != null
    const hasMax = form.max_mark !== '' && form.max_mark != null
    if (hasObtained !== hasMax) {
      return 'Enter both mark obtained and maximum mark, or neither.'
    }
    if (hasObtained && hasMax) {
      const o = Number(form.mark_obtained)
      const m = Number(form.max_mark)
      if (!Number.isFinite(o) || o < 0) return 'Mark obtained must be a number ≥ 0.'
      if (!Number.isFinite(m) || m <= 0) return 'Maximum mark must be > 0.'
      if (o > m) return 'Mark obtained cannot exceed the maximum mark.'
    }
    return ''
  }

  const handleSave = async (e) => {
    e.preventDefault()
    const v = validate()
    if (v) {
      setFormError(v)
      return
    }
    setFormError('')
    setSaving(true)
    try {
      const hasMark =
        form.mark_obtained !== '' && form.max_mark !== ''
      const payload = {
        module_id: selectedModuleId,
        title: form.title.trim(),
        type: form.type,
        weighting: Number(form.weighting),
        mark_obtained: hasMark ? Number(form.mark_obtained) : null,
        max_mark: hasMark ? Number(form.max_mark) : null,
        due_date: form.due_date || null,
        completed: hasMark,
        notes: form.notes.trim() || null,
      }
      if (editing) {
        await db.updateAssessment(editing.id, payload)
      } else {
        await db.createAssessment(payload)
      }
      setModalOpen(false)
      refresh()
    } catch (err) {
      setFormError(err?.message || 'Could not save assessment.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      await db.deleteAssessment(confirmDelete.id)
      setConfirmDelete(null)
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not delete assessment.')
      setConfirmDelete(null)
    }
  }

  const quickMarkComplete = async (a, obtained, max) => {
    try {
      await db.updateAssessment(a.id, {
        mark_obtained: obtained,
        max_mark: max,
        completed: true,
      })
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not update.')
    }
  }

  // -- Render ------------------------------------------------------------

  if (loading) return <Loading label="Loading marks…" />

  if (error) {
    return (
      <div className="card p-6">
        <div className="flex items-start gap-3 text-red-700">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">Could not load marks</p>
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
        icon={Calculator}
        title="No modules yet"
        description="Add modules first, then record assessments here."
      />
    )
  }

  // Colour for the summary banner
  const summaryTone = !summary.weightsValid
    ? 'border-amber-200 bg-amber-50 text-amber-800'
    : summary.isFinal
      ? summary.finalMark >= target
        ? 'border-green-200 bg-green-50 text-green-800'
        : 'border-red-200 bg-red-50 text-red-800'
      : 'border-brand-200 bg-brand-50 text-brand-800'

  return (
    <div className="space-y-6">
      {/* Header + module selector */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Marks</h2>
          <p className="text-sm text-gray-500">
            Record assessments, calculate weighted marks, and model what-if
            scenarios.
          </p>
        </div>
        <div className="flex gap-2">
          <div className="relative">
            <select
              value={selectedModuleId}
              onChange={(e) => setSelectedModuleId(e.target.value)}
              className="input appearance-none pr-8 min-w-56"
            >
              {modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.name}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          </div>
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Module summary */}
      {selectedModule && (
        <div className={`rounded-xl border p-4 ${summaryTone}`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide opacity-75">
                {summary.isFinal
                  ? 'Final module mark'
                  : 'Current weighted mark'}
              </p>
              <p className="mt-1 text-3xl font-semibold">
                {summary.isFinal
                  ? `${summary.finalMark.toFixed(1)}%`
                  : summary.currentPercent != null
                    ? `${summary.currentPercent.toFixed(1)}%`
                    : '—'}
              </p>
              <p className="mt-1 text-xs opacity-80">
                {summary.completedWeighting.toFixed(0)}% of{' '}
                {summary.totalWeighting.toFixed(0)}% weighting recorded
                {!summary.weightsValid && ' · structure not 100%'}
                {summary.isFinal &&
                  ` · target ${target}% ${summary.finalMark >= target ? 'reached ✅' : 'missed'}`}
              </p>
            </div>

            {/* Progress bar of weightings */}
            <div className="w-full max-w-xs">
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/60">
                <div
                  className="h-full rounded-full bg-current opacity-70"
                  style={{
                    width: `${Math.min(100, summary.completedWeighting)}%`,
                  }}
                />
              </div>
              <p className="mt-1 text-right text-xs opacity-80">
                {summary.completedWeighting.toFixed(0)} / 100
              </p>
            </div>
          </div>

          {/* Warnings / info */}
          <div className="mt-3 space-y-1 text-xs">
            {!summary.weightsValid && (
              <p className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Weightings total {summary.totalWeighting.toFixed(1)}%. Adjust
                them to sum to exactly 100% before a final mark can be
                calculated.
              </p>
            )}
            {summary.weightsValid && !summary.isFinal && (
              <p className="flex items-start gap-1.5">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Provisional — {100 - summary.completedWeighting}% of the module
                mark is still unrecorded.
              </p>
            )}
          </div>

          {/* Marks needed */}
          {needed && !needed.error && (
            <div className="mt-3 flex items-start gap-2 rounded-lg bg-white/70 px-3 py-2 text-xs">
              <Target className="mt-0.5 h-4 w-4 shrink-0" />
              {needed.alreadyAchieved ? (
                <span>
                  You have already secured a {target}% average on the recorded
                  portion of this module.
                </span>
              ) : needed.achievable ? (
                <span>
                  To reach{' '}
                  <strong className="font-semibold">{target}%</strong> overall,
                  you need an average of{' '}
                  <strong className="font-semibold">
                    {needed.needed.toFixed(1)}%
                  </strong>{' '}
                  on the remaining{' '}
                  {needed.remainingWeighting.toFixed(0)}% weighting.
                </span>
              ) : (
                <span>
                  Reaching {target}% requires{' '}
                  <strong className="font-semibold">
                    {needed.needed.toFixed(1)}%
                  </strong>{' '}
                  on the remaining work — not achievable with the current
                  weightings.
                </span>
              )}
            </div>
          )}
          {needed?.error && (
            <div className="mt-3 flex items-start gap-2 rounded-lg bg-white/70 px-3 py-2 text-xs">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{needed.error}</span>
            </div>
          )}
        </div>
      )}

      {/* Assessments list */}
      <div className="card p-4">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">
              Assessments · {selectedModule?.code}
            </h3>
            <p className="text-xs text-gray-500">
              {moduleAssessments.length} record
              {moduleAssessments.length === 1 ? '' : 's'}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => {
                setWhatIfOpen(true)
                const initial = {}
                for (const a of moduleAssessments) {
                  if (a.mark_obtained == null) {
                    initial[a.id] = ''
                  }
                }
                setWhatIfValues(initial)
              }}
              disabled={moduleAssessments.length === 0}
              className="btn-secondary"
            >
              <Sparkles className="h-4 w-4" /> What-if
            </button>
            <button onClick={openCreate} className="btn-primary">
              <Plus className="h-4 w-4" /> Add assessment
            </button>
          </div>
        </div>

        {moduleAssessments.length === 0 ? (
          <EmptyState
            icon={Calculator}
            title="No assessments yet"
            description="Add assessments with their weightings. When weightings total 100% and every mark is captured, the final module mark is calculated."
            action={
              <button onClick={openCreate} className="btn-primary">
                <Plus className="h-4 w-4" /> Add assessment
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3 text-right">Weight</th>
                  <th className="py-2 pr-3 text-right">Mark</th>
                  <th className="py-2 pr-3 text-right">%</th>
                  <th className="py-2 pr-3">Due</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody>
                {moduleAssessments.map((a) => {
                  const pct = assessmentPercent(a.mark_obtained, a.max_mark)
                  return (
                    <tr
                      key={a.id}
                      className="border-b border-gray-100 last:border-0 hover:bg-gray-50/60"
                    >
                      <td className="py-2 pr-3 font-medium text-gray-900">
                        {a.title}
                      </td>
                      <td className="py-2 pr-3 text-gray-600">
                        {TYPES.find((t) => t.value === a.type)?.label ?? a.type}
                      </td>
                      <td className="py-2 pr-3 text-right text-gray-700">
                        {Number(a.weighting).toFixed(0)}%
                      </td>
                      <td className="py-2 pr-3 text-right text-gray-700">
                        {a.mark_obtained != null
                          ? `${a.mark_obtained}/${a.max_mark}`
                          : '—'}
                      </td>
                      <td className="py-2 pr-3 text-right font-medium">
                        {pct != null ? (
                          <span
                            className={
                              pct >= target
                                ? 'text-green-600'
                                : pct >= target - 10
                                  ? 'text-amber-600'
                                  : 'text-red-600'
                            }
                          >
                            {pct.toFixed(1)}%
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-xs text-gray-500">
                        {a.due_date ? formatDate(a.due_date) : '—'}
                      </td>
                      <td className="py-2">
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => openEdit(a)}
                            className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                            aria-label="Edit assessment"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => setConfirmDelete(a)}
                            className="rounded-md p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-600"
                            aria-label="Delete assessment"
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

      {/* Overall across all modules */}
      {overall.count > 0 && (
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-900">
              Across all modules
            </h3>
            <span className="text-xs text-gray-500">
              {overall.count} module{overall.count === 1 ? '' : 's'} with marks
            </span>
          </div>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                Unweighted average
              </p>
              <p className="mt-1 text-xl font-semibold text-gray-900">
                {overall.avg != null ? `${overall.avg.toFixed(2)}%` : '—'}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                Credit-weighted
              </p>
              <p className="mt-1 text-xl font-semibold text-gray-900">
                {overall.cwa != null ? `${overall.cwa.toFixed(2)}%` : '—'}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                Highest
              </p>
              <p className="mt-1 truncate text-sm font-medium text-gray-900">
                {overall.highest
                  ? `${overall.highest.module.code} · ${overall.highest.mark.toFixed(1)}%`
                  : '—'}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                Lowest
              </p>
              <p className="mt-1 truncate text-sm font-medium text-gray-900">
                {overall.lowest
                  ? `${overall.lowest.module.code} · ${overall.lowest.mark.toFixed(1)}%`
                  : '—'}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs text-gray-500">
            These are calculated averages from your recorded assessments.
            Confirm the official UMP weighting and ranking rules with your
            faculty.
          </p>
        </div>
      )}

      {/* Add / Edit modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit assessment' : 'Add assessment'}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="btn-secondary"
              disabled={saving}
            >
              <X className="h-4 w-4" /> Cancel
            </button>
            <button
              type="submit"
              form="assessment-form"
              className="btn-primary"
              disabled={saving}
            >
              <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        <form id="assessment-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="label" htmlFor="a-title">Title</label>
            <input
              id="a-title"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className="input"
              placeholder="e.g. Assignment 1"
              maxLength={120}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="a-type">Type</label>
              <div className="relative">
                <select
                  id="a-type"
                  value={form.type}
                  onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                  className="input appearance-none pr-8"
                >
                  {TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="a-weighting">Weighting (%)</label>
              <input
                id="a-weighting"
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={form.weighting}
                onChange={(e) => setForm((f) => ({ ...f, weighting: e.target.value }))}
                className="input"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="a-obtained">Mark obtained</label>
              <input
                id="a-obtained"
                type="number"
                min={0}
                step="0.01"
                value={form.mark_obtained}
                onChange={(e) => setForm((f) => ({ ...f, mark_obtained: e.target.value }))}
                className="input"
                placeholder="Leave blank if not yet marked"
              />
            </div>
            <div>
              <label className="label" htmlFor="a-max">Maximum mark</label>
              <input
                id="a-max"
                type="number"
                min={1}
                step="0.01"
                value={form.max_mark}
                onChange={(e) => setForm((f) => ({ ...f, max_mark: e.target.value }))}
                className="input"
                placeholder="e.g. 100"
              />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="a-due">Due date</label>
            <input
              id="a-due"
              type="date"
              value={form.due_date}
              onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))}
              className="input"
            />
          </div>

          <div>
            <label className="label" htmlFor="a-notes">Notes</label>
            <textarea
              id="a-notes"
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
        title="Delete assessment?"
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
          <span className="font-medium text-gray-900">
            {confirmDelete?.title}
          </span>
          ? This cannot be undone.
        </p>
      </Modal>

      {/* What-if modal */}
      <Modal
        open={whatIfOpen}
        onClose={() => {
          setWhatIfOpen(false)
          setWhatIfValues({})
        }}
        title="What-if calculator"
        size="lg"
        footer={
          <button
            onClick={() => {
              setWhatIfOpen(false)
              setWhatIfValues({})
            }}
            className="btn-primary"
          >
            Close
          </button>
        }
      >
        <p className="mb-3 text-sm text-gray-600">
          Enter hypothetical percentages for any assessment — nothing is saved.
          Leave a field blank to keep its current value (if recorded) or leave
          it unrecorded.
        </p>

        <div className="space-y-2">
          {moduleAssessments.map((a) => {
            const existing = assessmentPercent(a.mark_obtained, a.max_mark)
            return (
              <div
                key={a.id}
                className="flex items-center gap-3 rounded-lg border border-gray-200 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-gray-900">
                    {a.title}
                  </p>
                  <p className="text-xs text-gray-500">
                    {Number(a.weighting).toFixed(0)}% weight
                    {existing != null
                      ? ` · current ${existing.toFixed(1)}%`
                      : ' · not yet marked'}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    value={whatIfValues[a.id] ?? ''}
                    onChange={(e) =>
                      setWhatIfValues((v) => ({
                        ...v,
                        [a.id]: e.target.value,
                      }))
                    }
                    className="input w-24 text-right"
                    placeholder={existing != null ? existing.toFixed(0) : '—'}
                  />
                  <span className="text-xs text-gray-500">%</span>
                </div>
              </div>
            )
          })}
        </div>

        {whatIfSummary && (
          <div className="mt-4 rounded-lg border border-brand-200 bg-brand-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-brand-700">
              Hypothetical result
            </p>
            <p className="mt-1 text-2xl font-semibold text-brand-900">
              {whatIfSummary.isFinal
                ? `${whatIfSummary.finalMark.toFixed(2)}% (final)`
                : whatIfSummary.currentPercent != null
                  ? `${whatIfSummary.currentPercent.toFixed(2)}% (current, ${whatIfSummary.completedWeighting.toFixed(0)}% weighted)`
                  : '—'}
            </p>
            {!whatIfSummary.weightsValid && (
              <p className="mt-1 text-xs text-amber-700">
                ⚠ Weightings don't total 100% — final mark cannot be calculated.
              </p>
            )}
            {whatIfSummary.isFinal && (
              <p
                className={`mt-1 text-xs font-medium ${
                  whatIfSummary.finalMark >= target
                    ? 'text-green-700'
                    : 'text-red-700'
                }`}
              >
                {whatIfSummary.finalMark >= target
                  ? `✅ At or above your ${target}% target`
                  : `Below your ${target}% target by ${(target - whatIfSummary.finalMark).toFixed(2)}%`}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}