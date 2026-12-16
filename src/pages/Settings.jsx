import { useEffect, useState, useCallback } from 'react'
import {
  Settings as SettingsIcon, Save, RefreshCw, AlertTriangle,
  Download, Upload, Trash2, Plus, Pencil, X, Check, Calendar,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import * as db from '../lib/db'
import { formatDate } from '../utils/dates'
import Loading from '../components/Loading'
import Modal from '../components/Modal'

const SECTIONS = [
  { id: 'profile', label: 'Profile' },
  { id: 'academic', label: 'Academic' },
  { id: 'years', label: 'Years & semesters' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'data', label: 'Data & backups' },
]

const EXPORT_TABLES = [
  'academic_years', 'semesters', 'modules', 'assessments',
  'study_sessions', 'assignments', 'examinations', 'revision_tasks',
  'notes', 'resources', 'goals', 'personal_tasks', 'notifications',
]

const IMPORT_ORDER = [
  'academic_years', 'semesters', 'modules', 'assessments',
  'examinations', 'study_sessions', 'revision_tasks', 'assignments',
  'notes', 'resources', 'goals', 'personal_tasks', 'notifications',
]

const DELETE_ORDER = [
  'assessments', 'study_sessions', 'revision_tasks', 'examinations',
  'assignments', 'resources', 'notes', 'goals', 'personal_tasks',
  'notifications', 'modules', 'semesters', 'academic_years',
]

export default function Settings() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [profile, setProfile] = useState(null)
  const [preferences, setPreferences] = useState(null)
  const [years, setYears] = useState([])
  const [semesters, setSemesters] = useState([])

  // Editable profile form
  const [profileForm, setProfileForm] = useState({
    full_name: '', institution: '', qualification: '',
    academic_year: 2027, target_average: 95,
    daily_study_target_hours: 7, main_goal: '',
  })
  const [profileErr, setProfileErr] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)

  // Year modal
  const [yearModal, setYearModal] = useState(false)
  const [yearForm, setYearForm] = useState('')
  const [yearErr, setYearErr] = useState('')

  // Semester modal
  const [semModal, setSemModal] = useState(false)
  const [semEditing, setSemEditing] = useState(null)
  const [semForm, setSemForm] = useState({ academic_year_id: '', name: '', number: 1, start_date: '', end_date: '' })
  const [semErr, setSemErr] = useState('')

  // Confirms
  const [confirmDeleteYear, setConfirmDeleteYear] = useState(null)
  const [confirmDeleteSem, setConfirmDeleteSem] = useState(null)
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false)
  const [deleteAllInput, setDeleteAllInput] = useState('')
  const [deleteAllBusy, setDeleteAllBusy] = useState(false)

  // Import/export
  const [exporting, setExporting] = useState(false)
  const [importFile, setImportFile] = useState(null)
  const [importBusy, setImportBusy] = useState(false)
  const [importConfirm, setImportConfirm] = useState(false)
  const [importResult, setImportResult] = useState('')

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const [p, pr, ys, ss] = await Promise.all([
          db.getProfile(),
          db.getPreferences(),
          db.listAcademicYears(),
          db.listSemesters(),
        ])
        if (!mounted) return
        setProfile(p)
        setPreferences(pr)
        setYears(ys ?? [])
        setSemesters(ss ?? [])
        setProfileForm({
          full_name: p?.full_name ?? '',
          institution: p?.institution ?? '',
          qualification: p?.qualification ?? '',
          academic_year: p?.academic_year ?? 2027,
          target_average: p?.target_average ?? 95,
          daily_study_target_hours: p?.daily_study_target_hours ?? 7,
          main_goal: p?.main_goal ?? '',
        })
      } catch (err) {
        if (mounted) setError(err?.message || 'Could not load settings.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [refreshKey])

  // Save profile
  const saveProfile = async (e) => {
    e.preventDefault()
    if (!profileForm.full_name.trim()) { setProfileErr('Name is required.'); return }
    const ta = Number(profileForm.target_average)
    if (!Number.isFinite(ta) || ta < 0 || ta > 100) {
      setProfileErr('Target average must be 0–100.'); return
    }
    const dt = Number(profileForm.daily_study_target_hours)
    if (!Number.isFinite(dt) || dt < 0 || dt > 24) {
      setProfileErr('Daily study target must be 0–24 hours.'); return
    }
    setProfileErr('')
    setProfileSaving(true)
    try {
      await db.updateProfile({
        full_name: profileForm.full_name.trim(),
        institution: profileForm.institution.trim() || null,
        qualification: profileForm.qualification.trim() || null,
        academic_year: Number(profileForm.academic_year) || 2027,
        target_average: ta,
        daily_study_target_hours: dt,
        main_goal: profileForm.main_goal.trim() || null,
      })
      refresh()
    } catch (err) {
      setProfileErr(err?.message || 'Could not save profile.')
    } finally {
      setProfileSaving(false)
    }
  }

  // Notification prefs
  const togglePref = async (key) => {
    if (!preferences) return
    try {
      await db.updatePreferences({ [key]: !preferences[key] })
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not update preferences.')
    }
  }

  // Years CRUD
  const openYearCreate = () => {
    setYearForm('')
    setYearErr('')
    setYearModal(true)
  }
  const saveYear = async (e) => {
    e.preventDefault()
    const y = Number(yearForm)
    if (!Number.isInteger(y) || y < 2000 || y > 2100) {
      setYearErr('Enter a year between 2000 and 2100.'); return
    }
    if (years.some((x) => x.year === y)) {
      setYearErr('That year already exists.'); return
    }
    try {
      const created = await db.createAcademicYear(y)
      // first year auto-active
      if (years.length === 0) await db.setActiveYear(created.id)
      setYearModal(false)
      refresh()
    } catch (err) {
      setYearErr(err?.message || 'Could not create year.')
    }
  }
  const makeActive = async (id) => {
    try {
      await db.setActiveYear(id)
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not set active year.')
    }
  }

  // Semesters CRUD
  const openSemCreate = (yearId) => {
    setSemEditing(null)
    setSemForm({
      academic_year_id: yearId ?? years.find((y) => y.is_active)?.id ?? years[0]?.id ?? '',
      name: '', number: 1, start_date: '', end_date: '',
    })
    setSemErr('')
    setSemModal(true)
  }
  const openSemEdit = (s) => {
    setSemEditing(s)
    setSemForm({
      academic_year_id: s.academic_year_id,
      name: s.name,
      number: s.number,
      start_date: s.start_date ?? '',
      end_date: s.end_date ?? '',
    })
    setSemErr('')
    setSemModal(true)
  }
  const saveSem = async (e) => {
    e.preventDefault()
    if (!semForm.academic_year_id) { setSemErr('Academic year is required.'); return }
    if (!semForm.name.trim()) { setSemErr('Name is required.'); return }
    setSemErr('')
    try {
      const payload = {
        academic_year_id: semForm.academic_year_id,
        name: semForm.name.trim(),
        number: Number(semForm.number) || 1,
        start_date: semForm.start_date || null,
        end_date: semForm.end_date || null,
      }
      if (semEditing) await db.updateSemester(semEditing.id, payload)
      else await db.createSemester(payload)
      setSemModal(false)
      refresh()
    } catch (err) {
      setSemErr(err?.message || 'Could not save semester.')
    }
  }
  const deleteYear = async () => {
    if (!confirmDeleteYear) return
    try {
      await supabase.from('academic_years').delete().eq('id', confirmDeleteYear.id)
      setConfirmDeleteYear(null)
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not delete year.')
      setConfirmDeleteYear(null)
    }
  }
  const deleteSem = async () => {
    if (!confirmDeleteSem) return
    try {
      await db.deleteSemester(confirmDeleteSem.id)
      setConfirmDeleteSem(null)
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not delete semester.')
      setConfirmDeleteSem(null)
    }
  }

  // Export
  const exportData = async () => {
    setExporting(true)
    setError('')
    try {
      const payload = { _meta: { exported_at: new Date().toISOString(), app: 'HitekaniSmartStudy' } }
      for (const t of EXPORT_TABLES) {
        const { data, error } = await supabase.from(t).select('*')
        if (error) throw error
        payload[t] = data ?? []
      }
      const json = JSON.stringify(payload, null, 2)
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `hitekani-smart-study-backup-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err?.message || 'Could not export data.')
    } finally {
      setExporting(false)
    }
  }

  // Import
  const handleImportPick = (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    setImportFile(f)
    setImportResult('')
  }
  const doImport = async () => {
    if (!importFile) return
    setImportBusy(true)
    setError('')
    try {
      const text = await importFile.text()
      const parsed = JSON.parse(text)
      const uid = (await supabase.auth.getSession()).data?.session?.user?.id
      if (!uid) throw new Error('Not authenticated')
      let inserted = 0
      for (const t of IMPORT_ORDER) {
        if (!Array.isArray(parsed[t])) continue
        const rows = parsed[t].map((r) => ({ ...r, user_id: uid }))
        if (rows.length === 0) continue
        const { error } = await supabase.from(t).upsert(rows, { onConflict: 'id' })
        if (error) throw new Error(`${t}: ${error.message}`)
        inserted += rows.length
      }
      setImportResult(`Imported ${inserted} records.`)
      setImportFile(null)
      setImportConfirm(false)
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not import.')
    } finally {
      setImportBusy(false)
    }
  }

  // Delete all
  const deleteAllData = async () => {
    setDeleteAllBusy(true)
    setError('')
    try {
      const uid = (await supabase.auth.getSession()).data?.session?.user?.id
      if (!uid) throw new Error('Not authenticated')
      // Delete storage files first
      try {
        const { data: files } = await supabase.storage.from('resources').list(`${uid}/`)
        if (files && files.length > 0) {
          await supabase.storage.from('resources').remove(files.map((f) => `${uid}/${f.name}`))
        }
      } catch { /* ignore */ }
      for (const t of DELETE_ORDER) {
        const { error } = await supabase.from(t).delete().eq('user_id', uid)
        if (error) throw new Error(`${t}: ${error.message}`)
      }
      setConfirmDeleteAll(false)
      setDeleteAllInput('')
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not delete data.')
    } finally {
      setDeleteAllBusy(false)
    }
  }

  if (loading) return <Loading label="Loading settings…" />

  if (error && !profile) {
    return (
      <div className="card p-6">
        <div className="flex items-start gap-3 text-red-700">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">Could not load settings</p>
            <p className="mt-1 text-sm text-gray-600">{error}</p>
          </div>
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      </div>
    )
  }

  const yearMap = new Map(years.map((y) => [y.id, y]))

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Settings</h2>
        <p className="text-sm text-gray-500">
          Manage your profile, academic structure, preferences and data.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* PROFILE */}
      <div className="card p-5">
        <h3 className="mb-4 text-base font-semibold text-gray-900">Profile</h3>
        <form onSubmit={saveProfile} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="s-name">Full name</label>
              <input
                id="s-name"
                value={profileForm.full_name}
                onChange={(e) => setProfileForm((f) => ({ ...f, full_name: e.target.value }))}
                className="input" maxLength={80}
              />
            </div>
            <div>
              <label className="label">Email</label>
              <input value={profile?.email ?? ''} disabled className="input bg-gray-50 text-gray-500" />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="s-inst">Institution</label>
              <input
                id="s-inst"
                value={profileForm.institution}
                onChange={(e) => setProfileForm((f) => ({ ...f, institution: e.target.value }))}
                className="input" maxLength={120}
              />
            </div>
            <div>
              <label className="label" htmlFor="s-qual">Qualification</label>
              <input
                id="s-qual"
                value={profileForm.qualification}
                onChange={(e) => setProfileForm((f) => ({ ...f, qualification: e.target.value }))}
                className="input" maxLength={80}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="s-yr">Academic year</label>
              <input
                id="s-yr"
                type="number"
                value={profileForm.academic_year}
                onChange={(e) => setProfileForm((f) => ({ ...f, academic_year: e.target.value }))}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="s-target">Target average (%)</label>
              <input
                id="s-target"
                type="number" min={0} max={100} step="0.1"
                value={profileForm.target_average}
                onChange={(e) => setProfileForm((f) => ({ ...f, target_average: e.target.value }))}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="s-daily">Daily study target (h)</label>
              <input
                id="s-daily"
                type="number" min={0} max={24} step="0.5"
                value={profileForm.daily_study_target_hours}
                onChange={(e) => setProfileForm((f) => ({ ...f, daily_study_target_hours: e.target.value }))}
                className="input"
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="s-goal">Main goal</label>
            <input
              id="s-goal"
              value={profileForm.main_goal}
              onChange={(e) => setProfileForm((f) => ({ ...f, main_goal: e.target.value }))}
              className="input"
              placeholder="e.g. Faculty Top 5"
              maxLength={80}
            />
          </div>

          {profileErr && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{profileErr}</span>
            </div>
          )}

          <div>
            <button type="submit" disabled={profileSaving} className="btn-primary">
              <Save className="h-4 w-4" /> {profileSaving ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </form>
      </div>

      {/* YEARS & SEMESTERS */}
      <div className="card p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold text-gray-900">Years & semesters</h3>
          <button onClick={openYearCreate} className="btn-secondary">
            <Plus className="h-4 w-4" /> Add year
          </button>
        </div>

        {years.length === 0 ? (
          <p className="rounded-lg bg-amber-50 px-3 py-3 text-sm text-amber-800">
            No academic years yet. Add one to start creating semesters and modules.
          </p>
        ) : (
          <div className="space-y-4">
            {years.map((y) => {
              const ySems = semesters
                .filter((s) => s.academic_year_id === y.id)
                .sort((a, b) => a.number - b.number)
              return (
                <div key={y.id} className="rounded-lg border border-gray-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-semibold text-gray-900">{y.year}</h4>
                      {y.is_active && (
                        <span className="badge bg-green-100 text-green-700">
                          <Check className="mr-1 h-3 w-3" /> Active
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      {!y.is_active && (
                        <button onClick={() => makeActive(y.id)} className="btn-secondary text-xs">
                          Set active
                        </button>
                      )}
                      <button
                        onClick={() => openSemCreate(y.id)}
                        className="btn-secondary text-xs"
                      >
                        <Plus className="h-3 w-3" /> Semester
                      </button>
                      <button
                        onClick={() => setConfirmDeleteYear(y)}
                        className="rounded-md p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-600"
                        aria-label="Delete year"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {ySems.length === 0 ? (
                    <p className="mt-2 text-xs text-gray-500">
                      No semesters yet — click "Semester" to add one.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-1">
                      {ySems.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between rounded-md bg-gray-50 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-gray-900">{s.name}</p>
                            {(s.start_date || s.end_date) && (
                              <p className="text-xs text-gray-500">
                                {s.start_date ? formatDate(s.start_date) : '—'} →{' '}
                                {s.end_date ? formatDate(s.end_date) : '—'}
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <button
                              onClick={() => openSemEdit(s)}
                              className="rounded-md p-1.5 text-gray-500 hover:bg-gray-200 hover:text-gray-900"
                              aria-label="Edit semester"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => setConfirmDeleteSem(s)}
                              className="rounded-md p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-600"
                              aria-label="Delete semester"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* NOTIFICATIONS */}
      {preferences && (
        <div className="card p-5">
          <h3 className="mb-4 text-base font-semibold text-gray-900">Notifications</h3>
          <div className="space-y-3">
            {[
              { key: 'notify_assignments', label: 'Assignment reminders' },
              { key: 'notify_exams', label: 'Exam reminders' },
              { key: 'notify_study', label: 'Study session reminders' },
              { key: 'notify_goals', label: 'Goal progress updates' },
              { key: 'notify_overdue', label: 'Overdue alerts' },
            ].map(({ key, label }) => (
              <label key={key} className="flex items-center justify-between gap-4 py-1">
                <span className="text-sm text-gray-700">{label}</span>
                <button
                  type="button"
                  onClick={() => togglePref(key)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                    preferences[key] ? 'bg-brand-600' : 'bg-gray-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                      preferences[key] ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* DATA */}
      <div className="card p-5">
        <h3 className="mb-4 text-base font-semibold text-gray-900">Data & backups</h3>

        <div className="space-y-4">
          {/* Export */}
          <div className="rounded-lg border border-gray-200 p-4">
            <p className="text-sm font-medium text-gray-900">Export all data</p>
            <p className="mt-1 text-xs text-gray-500">
              Downloads a JSON backup of every academic record. Keep it somewhere safe.
            </p>
            <button onClick={exportData} disabled={exporting} className="btn-secondary mt-3">
              <Download className="h-4 w-4" /> {exporting ? 'Exporting…' : 'Download backup'}
            </button>
          </div>

          {/* Import */}
          <div className="rounded-lg border border-gray-200 p-4">
            <p className="text-sm font-medium text-gray-900">Import backup</p>
            <p className="mt-1 text-xs text-gray-500">
              Restores records from a previously exported JSON file. Existing records with the same IDs are overwritten. Other records are kept.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input
                type="file"
                accept="application/json,.json"
                onChange={handleImportPick}
                className="text-xs"
              />
              {importFile && (
                <button onClick={() => setImportConfirm(true)} className="btn-primary">
                  <Upload className="h-4 w-4" /> Import {importFile.name}
                </button>
              )}
            </div>
            {importResult && (
              <p className="mt-2 text-xs font-medium text-green-700">{importResult}</p>
            )}
          </div>

          {/* Danger zone */}
          <div className="rounded-lg border border-red-200 bg-red-50 p-4">
            <p className="text-sm font-medium text-red-800">Danger zone</p>
            <p className="mt-1 text-xs text-red-700">
              Permanently delete all your academic records. Your account and profile remain, but every module, mark, session, task, note and file is removed. This cannot be undone.
            </p>
            <button
              onClick={() => setConfirmDeleteAll(true)}
              className="btn-danger mt-3"
            >
              <Trash2 className="h-4 w-4" /> Delete all data
            </button>
          </div>
        </div>
      </div>

      {/* Year modal */}
      <Modal
        open={yearModal}
        onClose={() => setYearModal(false)}
        title="Add academic year"
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setYearModal(false)} className="btn-secondary">
              <X className="h-4 w-4" /> Cancel
            </button>
            <button type="submit" form="year-form" className="btn-primary">
              <Save className="h-4 w-4" /> Save
            </button>
          </>
        }
      >
        <form id="year-form" onSubmit={saveYear} className="space-y-4">
          <div>
            <label className="label" htmlFor="y-input">Year</label>
            <input
              id="y-input"
              type="number"
              min={2000} max={2100}
              value={yearForm}
              onChange={(e) => setYearForm(e.target.value)}
              className="input"
              placeholder="2027"
            />
          </div>
          {yearErr && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{yearErr}</span>
            </div>
          )}
        </form>
      </Modal>

      {/* Semester modal */}
      <Modal
        open={semModal}
        onClose={() => setSemModal(false)}
        title={semEditing ? 'Edit semester' : 'Add semester'}
        footer={
          <>
            <button type="button" onClick={() => setSemModal(false)} className="btn-secondary">
              <X className="h-4 w-4" /> Cancel
            </button>
            <button type="submit" form="sem-form" className="btn-primary">
              <Save className="h-4 w-4" /> Save
            </button>
          </>
        }
      >
        <form id="sem-form" onSubmit={saveSem} className="space-y-4">
          <div>
            <label className="label" htmlFor="sm-year">Academic year</label>
            <select
              id="sm-year"
              value={semForm.academic_year_id}
              onChange={(e) => setSemForm((f) => ({ ...f, academic_year_id: e.target.value }))}
              className="input"
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>{y.year}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="label" htmlFor="sm-name">Name</label>
              <input
                id="sm-name"
                value={semForm.name}
                onChange={(e) => setSemForm((f) => ({ ...f, name: e.target.value }))}
                className="input"
                placeholder="Semester 1"
              />
            </div>
            <div>
              <label className="label" htmlFor="sm-num">Number</label>
              <select
                id="sm-num"
                value={semForm.number}
                onChange={(e) => setSemForm((f) => ({ ...f, number: Number(e.target.value) }))}
                className="input"
              >
                <option value={1}>1</option>
                <option value={2}>2</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="sm-start">Start date</label>
              <input
                id="sm-start"
                type="date"
                value={semForm.start_date}
                onChange={(e) => setSemForm((f) => ({ ...f, start_date: e.target.value }))}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="sm-end">End date</label>
              <input
                id="sm-end"
                type="date"
                value={semForm.end_date}
                onChange={(e) => setSemForm((f) => ({ ...f, end_date: e.target.value }))}
                className="input"
              />
            </div>
          </div>
          {semErr && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{semErr}</span>
            </div>
          )}
        </form>
      </Modal>

      {/* Delete year */}
      <Modal
        open={!!confirmDeleteYear}
        onClose={() => setConfirmDeleteYear(null)}
        title="Delete academic year?"
        size="sm"
        footer={
          <>
            <button onClick={() => setConfirmDeleteYear(null)} className="btn-secondary">
              <X className="h-4 w-4" /> Cancel
            </button>
            <button onClick={deleteYear} className="btn-danger">
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          Deleting <span className="font-medium text-gray-900">{confirmDeleteYear?.year}</span>{' '}
          will permanently remove all its semesters, modules, marks and related records.
          This cannot be undone.
        </p>
      </Modal>

      {/* Delete semester */}
      <Modal
        open={!!confirmDeleteSem}
        onClose={() => setConfirmDeleteSem(null)}
        title="Delete semester?"
        size="sm"
        footer={
          <>
            <button onClick={() => setConfirmDeleteSem(null)} className="btn-secondary">
              <X className="h-4 w-4" /> Cancel
            </button>
            <button onClick={deleteSem} className="btn-danger">
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          Deleting <span className="font-medium text-gray-900">{confirmDeleteSem?.name}</span>{' '}
          will permanently remove all its modules and linked records.
        </p>
      </Modal>

      {/* Import confirmation */}
      <Modal
        open={importConfirm}
        onClose={() => setImportConfirm(false)}
        title="Import backup?"
        size="sm"
        footer={
          <>
            <button onClick={() => setImportConfirm(false)} className="btn-secondary" disabled={importBusy}>
              <X className="h-4 w-4" /> Cancel
            </button>
            <button onClick={doImport} className="btn-primary" disabled={importBusy}>
              <Upload className="h-4 w-4" /> {importBusy ? 'Importing…' : 'Import'}
            </button>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          Records with matching IDs will be overwritten with the values from the
          backup file. Records that exist only in your current database will be
          preserved. Continue?
        </p>
      </Modal>

      {/* Delete all confirmation — requires typing */}
      <Modal
        open={confirmDeleteAll}
        onClose={() => {
          setConfirmDeleteAll(false)
          setDeleteAllInput('')
        }}
        title="Delete ALL data?"
        size="sm"
        footer={
          <>
            <button
              onClick={() => { setConfirmDeleteAll(false); setDeleteAllInput('') }}
              className="btn-secondary" disabled={deleteAllBusy}
            >
              <X className="h-4 w-4" /> Cancel
            </button>
            <button
              onClick={deleteAllData}
              disabled={deleteAllInput !== 'DELETE' || deleteAllBusy}
              className="btn-danger"
            >
              <Trash2 className="h-4 w-4" /> {deleteAllBusy ? 'Deleting…' : 'Permanently delete'}
            </button>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          This will permanently delete every module, assessment, study session,
          assignment, exam, note, resource, goal, personal task and uploaded file.
          Your account and profile will remain.
        </p>
        <p className="mt-2 text-sm text-red-700">
          This cannot be undone. Type <strong>DELETE</strong> below to confirm.
        </p>
        <input
          value={deleteAllInput}
          onChange={(e) => setDeleteAllInput(e.target.value)}
          className="input mt-3"
          placeholder="Type DELETE to confirm"
        />
      </Modal>
    </div>
  )
}