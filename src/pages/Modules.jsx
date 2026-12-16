import { useEffect, useState, useMemo, useCallback } from 'react'
import {
  BookOpen, Plus, Pencil, Trash2, RefreshCw, AlertTriangle,
  Save, X, ChevronDown, Info, CheckCircle2,
} from 'lucide-react'
import * as db from '../lib/db'
import { moduleMarkSummary } from '../utils/calc'
import Loading from '../components/Loading'
import EmptyState from '../components/EmptyState'
import Modal from '../components/Modal'

const EMPTY_FORM = {
  semester_id: '',
  code: '',
  name: '',
  credits: 12,
  lecturer: '',
  description: '',
  color: '#2563eb',
}

export default function Modules() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [modules, setModules] = useState([])
  const [semesters, setSemesters] = useState([])
  const [assessments, setAssessments] = useState([])

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const [confirmDelete, setConfirmDelete] = useState(null)

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const [mods, sems, ass] = await Promise.all([
          db.listAllModules(),
          db.listSemesters(),
          db.listAllAssessments(),
        ])
        if (!mounted) return
        setModules(mods ?? [])
        setSemesters(sems ?? [])
        setAssessments(ass ?? [])
      } catch (err) {
        if (mounted) setError(err?.message || 'Could not load modules.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => {
      mounted = false
    }
  }, [refreshKey])

  // Map semester_id -> semester for display
  const semesterMap = useMemo(() => {
    const m = new Map()
    for (const s of semesters) m.set(s.id, s)
    return m
  }, [semesters])

  // Group modules by semester for display
  const grouped = useMemo(() => {
    const bySem = new Map()
    for (const sem of semesters) {
      bySem.set(sem.id, [])
    }
    for (const mod of modules) {
      if (!bySem.has(mod.semester_id)) bySem.set(mod.semester_id, [])
      bySem.get(mod.semester_id).push(mod)
    }
    return Array.from(bySem.entries())
      .map(([semId, mods]) => ({
        semester: semesterMap.get(semId) ?? { id: semId, name: 'Unassigned' },
        modules: mods.sort((a, b) => a.code.localeCompare(b.code)),
      }))
      .sort((a, b) => (a.semester.number ?? 99) - (b.semester.number ?? 99))
  }, [semesters, modules, semesterMap])

  // Per-module current mark (from assessments)
  const markByModule = useMemo(() => {
    const byMod = new Map()
    for (const a of assessments) {
      if (!byMod.has(a.module_id)) byMod.set(a.module_id, [])
      byMod.get(a.module_id).push(a)
    }
    const out = new Map()
    for (const m of modules) {
      const list = byMod.get(m.id) ?? []
      const summary = moduleMarkSummary(list)
      out.set(m.id, {
        mark: summary.isFinal ? summary.finalMark : summary.currentPercent,
        isFinal: summary.isFinal,
        weightsValid: summary.weightsValid,
      })
    }
    return out
  }, [modules, assessments])

  const openCreate = () => {
    setEditing(null)
    setForm({
      ...EMPTY_FORM,
      semester_id: semesters[0]?.id ?? '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (mod) => {
    setEditing(mod)
    setForm({
      semester_id: mod.semester_id,
      code: mod.code,
      name: mod.name,
      credits: mod.credits,
      lecturer: mod.lecturer ?? '',
      description: mod.description ?? '',
      color: mod.color ?? '#2563eb',
    })
    setFormError('')
    setModalOpen(true)
  }

  const validate = () => {
    if (!form.semester_id) return 'Please choose a semester.'
    if (!form.code.trim()) return 'Module code is required.'
    if (!form.name.trim()) return 'Module name is required.'
    const credits = Number(form.credits)
    if (!Number.isFinite(credits) || credits <= 0 || credits > 100) {
      return 'Credits must be a number between 1 and 100.'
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
      const payload = {
        semester_id: form.semester_id,
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        credits: Number(form.credits),
        lecturer: form.lecturer.trim() || null,
        description: form.description.trim() || null,
        color: form.color || '#2563eb',
      }
      if (editing) {
        await db.updateModule(editing.id, payload)
      } else {
        await db.createModule(payload)
      }
      setModalOpen(false)
      refresh()
    } catch (err) {
      setFormError(err?.message || 'Could not save module.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      await db.deleteModule(confirmDelete.id)
      setConfirmDelete(null)
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not delete module.')
      setConfirmDelete(null)
    }
  }

  if (loading) return <Loading label="Loading modules…" />

  if (error) {
    return (
      <div className="card p-6">
        <div className="flex items-start gap-3 text-red-700">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">Could not load modules</p>
            <p className="mt-1 text-sm text-gray-600">{error}</p>
          </div>
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      </div>
    )
  }

  const hasSemesters = semesters.length > 0

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Modules</h2>
          <p className="text-sm text-gray-500">
            {modules.length} module{modules.length === 1 ? '' : 's'} across{' '}
            {semesters.length} semester{semesters.length === 1 ? '' : 's'}
          </p>
        </div>
        <button
          onClick={openCreate}
          disabled={!hasSemesters}
          className="btn-primary self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" /> Add module
        </button>
      </div>

      {!hasSemesters && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            You need at least one semester first. Create an academic year and
            semester in Settings, then come back here.
          </span>
        </div>
      )}

      {modules.length === 0 && hasSemesters && (
        <EmptyState
          icon={BookOpen}
          title="No modules yet"
          description="Add your first module to start tracking marks, study sessions and assignments."
          action={
            <button onClick={openCreate} className="btn-primary">
              <Plus className="h-4 w-4" /> Add module
            </button>
          }
        />
      )}

      {/* Grouped lists */}
      {grouped.map(({ semester, modules: mods }) => (
        <div key={semester.id} className="space-y-3">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-gray-900">
              {semester.name}
            </h3>
            <span className="badge bg-gray-100 text-gray-600">
              {mods.length} module{mods.length === 1 ? '' : 's'}
            </span>
          </div>

          {mods.length === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-300 bg-white px-3 py-4 text-sm text-gray-500">
              No modules in this semester yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {mods.map((mod) => {
                const mMark = markByModule.get(mod.id)
                const hasMark = mMark && mMark.mark != null
                return (
                  <div key={mod.id} className="card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: mod.color || '#2563eb' }}
                          />
                          <p className="truncate text-sm font-semibold text-gray-900">
                            {mod.code}
                          </p>
                        </div>
                        <p className="mt-1 truncate text-sm text-gray-700">
                          {mod.name}
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          {mod.credits} credits
                          {mod.lecturer ? ` · ${mod.lecturer}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          onClick={() => openEdit(mod)}
                          className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                          aria-label="Edit module"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setConfirmDelete(mod)}
                          className="rounded-md p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-600"
                          aria-label="Delete module"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {hasMark ? (
                      <div className="mt-3 flex items-center gap-2">
                        <span
                          className={`badge ${
                            mMark.isFinal
                              ? 'bg-green-100 text-green-700'
                              : 'bg-brand-100 text-brand-700'
                          }`}
                        >
                          {mMark.isFinal ? 'Final' : 'Current'}:{' '}
                          {mMark.mark.toFixed(1)}%
                        </span>
                        {mMark.isFinal ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
                        ) : null}
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-gray-400">
                        No marks recorded yet
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ))}

      {/* Add / Edit modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit module' : 'Add module'}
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
              form="module-form"
              className="btn-primary"
              disabled={saving}
            >
              <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        <form id="module-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="label" htmlFor="semester_id">Semester</label>
            <div className="relative">
              <select
                id="semester_id"
                value={form.semester_id}
                onChange={(e) =>
                  setForm((f) => ({ ...f, semester_id: e.target.value }))
                }
                className="input appearance-none pr-8"
              >
                <option value="">Choose a semester…</option>
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="code">Module code</label>
              <input
                id="code"
                value={form.code}
                onChange={(e) =>
                  setForm((f) => ({ ...f, code: e.target.value }))
                }
                className="input"
                placeholder="e.g. JAV101"
                maxLength={20}
              />
            </div>
            <div>
              <label className="label" htmlFor="credits">Credits</label>
              <input
                id="credits"
                type="number"
                min={1}
                max={100}
                value={form.credits}
                onChange={(e) =>
                  setForm((f) => ({ ...f, credits: e.target.value }))
                }
                className="input"
              />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="name">Module name</label>
            <input
              id="name"
              value={form.name}
              onChange={(e) =>
                setForm((f) => ({ ...f, name: e.target.value }))
              }
              className="input"
              placeholder="e.g. Java Programming"
              maxLength={120}
            />
          </div>

          <div>
            <label className="label" htmlFor="lecturer">Lecturer</label>
            <input
              id="lecturer"
              value={form.lecturer}
              onChange={(e) =>
                setForm((f) => ({ ...f, lecturer: e.target.value }))
              }
              className="input"
              placeholder="Optional"
              maxLength={80}
            />
          </div>

          <div>
            <label className="label" htmlFor="description">Description</label>
            <textarea
              id="description"
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
              className="input min-h-20"
              placeholder="Optional"
              maxLength={500}
            />
          </div>

          <div>
            <label className="label" htmlFor="color">Colour</label>
            <div className="flex items-center gap-2">
              <input
                id="color"
                type="color"
                value={form.color}
                onChange={(e) =>
                  setForm((f) => ({ ...f, color: e.target.value }))
                }
                className="h-9 w-16 cursor-pointer rounded border border-gray-300"
              />
              <input
                value={form.color}
                onChange={(e) =>
                  setForm((f) => ({ ...f, color: e.target.value }))
                }
                className="input max-w-32 font-mono text-xs"
                maxLength={7}
              />
            </div>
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
        title="Delete module?"
        size="sm"
        footer={
          <>
            <button
              onClick={() => setConfirmDelete(null)}
              className="btn-secondary"
            >
              <X className="h-4 w-4" /> Cancel
            </button>
            <button onClick={handleDelete} className="btn-danger">
              <Trash2 className="h-4 w-4" /> Delete module
            </button>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          This will permanently delete{' '}
          <span className="font-medium text-gray-900">
            {confirmDelete?.code} — {confirmDelete?.name}
          </span>
          .
        </p>
        <p className="mt-2 text-sm text-red-700">
          All assessments, study sessions and links to this module will also be
          removed. This cannot be undone.
        </p>
      </Modal>
    </div>
  )
}