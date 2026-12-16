import { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import {
  FileText, Plus, Pencil, Trash2, RefreshCw, AlertTriangle,
  Save, X, ChevronDown, Search, Upload, Download, Link2,
  FileImage, FileSpreadsheet, File, ExternalLink, Info,
} from 'lucide-react'
import * as db from '../lib/db'
import { formatDate, humanizeRelative } from '../utils/dates'
import Loading from '../components/Loading'
import EmptyState from '../components/EmptyState'
import Modal from '../components/Modal'

const NOTE_CATEGORIES = [
  { value: 'general', label: 'General' },
  { value: 'lecture', label: 'Lecture notes' },
  { value: 'summary', label: 'Summary' },
  { value: 'formula', label: 'Formula / code' },
  { value: 'exam', label: 'Exam prep' },
]

const RESOURCE_TYPES = [
  { value: 'pdf',   label: 'PDF',       accept: '.pdf,application/pdf' },
  { value: 'doc',   label: 'Word',      accept: '.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  { value: 'ppt',   label: 'PowerPoint',accept: '.ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  { value: 'image', label: 'Image',     accept: 'image/*' },
  { value: 'link',  label: 'External link', accept: null },
  { value: 'other', label: 'Other file', accept: '*' },
]

const MAX_FILE_MB = 50

const EMPTY_NOTE = {
  module_id: '',
  title: '',
  content: '',
  category: 'general',
}

const EMPTY_RES = {
  module_id: '',
  title: '',
  type: 'pdf',
  external_url: '',
  notes: '',
}

function iconForType(type) {
  if (type === 'image') return FileImage
  if (type === 'link') return Link2
  if (type === 'doc' || type === 'ppt') return FileSpreadsheet
  return File
}

export default function Notes() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [modules, setModules] = useState([])
  const [notes, setNotes] = useState([])
  const [resources, setResources] = useState([])

  const [tab, setTab] = useState('notes') // notes | resources
  const [search, setSearch] = useState('')
  const [moduleFilter, setModuleFilter] = useState('')

  // Note modal
  const [noteModal, setNoteModal] = useState(false)
  const [noteEditing, setNoteEditing] = useState(null)
  const [noteForm, setNoteForm] = useState(EMPTY_NOTE)
  const [noteErr, setNoteErr] = useState('')
  const [noteSaving, setNoteSaving] = useState(false)

  // Resource modal
  const [resModal, setResModal] = useState(false)
  const [resEditing, setResEditing] = useState(null)
  const [resForm, setResForm] = useState(EMPTY_RES)
  const [resErr, setResErr] = useState('')
  const [resSaving, setResSaving] = useState(false)
  const [uploadFile, setUploadFile] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [downloadBusy, setDownloadBusy] = useState(null)

  const [confirmDelete, setConfirmDelete] = useState(null)
  const fileInputRef = useRef(null)

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const [mods, nt, rs] = await Promise.all([
          db.listAllModules(),
          db.listNotes(),
          db.listResources(),
        ])
        if (!mounted) return
        setModules(mods ?? [])
        setNotes(nt ?? [])
        setResources(rs ?? [])
      } catch (err) {
        if (mounted) setError(err?.message || 'Could not load notes.')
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

  const q = search.trim().toLowerCase()

  const filteredNotes = useMemo(() => {
    return notes.filter((n) => {
      if (moduleFilter && n.module_id !== moduleFilter) return false
      if (!q) return true
      return (
        n.title.toLowerCase().includes(q) ||
        (n.content || '').toLowerCase().includes(q) ||
        (n.category || '').toLowerCase().includes(q)
      )
    })
  }, [notes, q, moduleFilter])

  const filteredResources = useMemo(() => {
    return resources.filter((r) => {
      if (moduleFilter && r.module_id !== moduleFilter) return false
      if (!q) return true
      return (
        r.title.toLowerCase().includes(q) ||
        (r.notes || '').toLowerCase().includes(q) ||
        (r.external_url || '').toLowerCase().includes(q)
      )
    })
  }, [resources, q, moduleFilter])

  // Note CRUD
  const openNoteCreate = () => {
    setNoteEditing(null)
    setNoteForm({ ...EMPTY_NOTE, module_id: modules[0]?.id ?? '' })
    setNoteErr('')
    setNoteModal(true)
  }
  const openNoteEdit = (n) => {
    setNoteEditing(n)
    setNoteForm({
      module_id: n.module_id ?? '',
      title: n.title,
      content: n.content ?? '',
      category: n.category ?? 'general',
    })
    setNoteErr('')
    setNoteModal(true)
  }
  const saveNote = async (e) => {
    e.preventDefault()
    if (!noteForm.title.trim()) { setNoteErr('Title is required.'); return }
    setNoteErr('')
    setNoteSaving(true)
    try {
      const payload = {
        module_id: noteForm.module_id || null,
        title: noteForm.title.trim(),
        content: noteForm.content,
        category: noteForm.category,
      }
      if (noteEditing) await db.updateNote(noteEditing.id, payload)
      else await db.createNote(payload)
      setNoteModal(false)
      refresh()
    } catch (err) {
      setNoteErr(err?.message || 'Could not save note.')
    } finally {
      setNoteSaving(false)
    }
  }

  // Resource CRUD
  const openResCreate = () => {
    setResEditing(null)
    setResForm({ ...EMPTY_RES, module_id: modules[0]?.id ?? '' })
    setUploadFile(null)
    setResErr('')
    setResModal(true)
  }
  const openResEdit = (r) => {
    setResEditing(r)
    setResForm({
      module_id: r.module_id ?? '',
      title: r.title,
      type: r.type,
      external_url: r.external_url ?? '',
      notes: r.notes ?? '',
    })
    setUploadFile(null)
    setResErr('')
    setResModal(true)
  }
  const handleFilePick = (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    if (f.size > MAX_FILE_MB * 1024 * 1024) {
      setResErr(`File is larger than ${MAX_FILE_MB} MB.`)
      return
    }
    setUploadFile(f)
    setResErr('')
    if (!resForm.title.trim()) {
      setResForm((rf) => ({ ...rf, title: f.name.replace(/\.[^.]+$/, '') }))
    }
  }
  const saveResource = async (e) => {
    e.preventDefault()
    if (!resForm.title.trim()) { setResErr('Title is required.'); return }
    if (resForm.type === 'link') {
      if (!resForm.external_url.trim()) { setResErr('URL is required for link resources.'); return }
      try { new URL(resForm.external_url.trim()) } catch { setResErr('Enter a valid URL.'); return }
    } else if (!resEditing && !uploadFile) {
      setResErr('Choose a file to upload.')
      return
    }
    setResErr('')
    setResSaving(true)
    try {
      let storage_path = resEditing?.storage_path ?? null
      let file_size = resEditing?.file_size ?? null

      if (resForm.type !== 'link' && uploadFile) {
        setUploading(true)
        const up = await db.uploadResourceFile(uploadFile)
        storage_path = up.path
        file_size = up.size
        setUploading(false)
      }

      const payload = {
        module_id: resForm.module_id || null,
        title: resForm.title.trim(),
        type: resForm.type,
        storage_path: resForm.type === 'link' ? null : storage_path,
        external_url: resForm.type === 'link' ? resForm.external_url.trim() : null,
        file_size: resForm.type === 'link' ? null : file_size,
        notes: resForm.notes.trim() || null,
      }
      if (resEditing) await db.updateResource(resEditing.id, payload)
      else await db.createResource(payload)
      setResModal(false)
      setUploadFile(null)
      refresh()
    } catch (err) {
      setResErr(err?.message || 'Could not save resource.')
    } finally {
      setResSaving(false)
      setUploading(false)
    }
  }

  const downloadResource = async (r) => {
    if (r.type === 'link') {
      window.open(r.external_url, '_blank', 'noopener,noreferrer')
      return
    }
    setDownloadBusy(r.id)
    try {
      const url = await db.getResourceSignedUrl(r.storage_path)
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setError(err?.message || 'Could not generate download link.')
    } finally {
      setDownloadBusy(null)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      if (confirmDelete.type === 'note') {
        await db.deleteNote(confirmDelete.id)
      } else {
        const r = resources.find((x) => x.id === confirmDelete.id)
        if (r?.storage_path) {
          try { await db.deleteResourceFile(r.storage_path) } catch { /* ignore */ }
        }
        await db.deleteResource(confirmDelete.id)
      }
      setConfirmDelete(null)
      refresh()
    } catch (err) {
      setError(err?.message || 'Could not delete.')
      setConfirmDelete(null)
    }
  }

  if (loading) return <Loading label="Loading notes & resources…" />

  if (error) {
    return (
      <div className="card p-6">
        <div className="flex items-start gap-3 text-red-700">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">Could not load notes</p>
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
          <h2 className="text-lg font-semibold text-gray-900">Notes & resources</h2>
          <p className="text-sm text-gray-500">
            {notes.length} note{notes.length === 1 ? '' : 's'} ·{' '}
            {resources.length} resource{resources.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            onClick={tab === 'notes' ? openNoteCreate : openResCreate}
            className="btn-primary"
          >
            <Plus className="h-4 w-4" />
            {tab === 'notes' ? 'New note' : 'Upload resource'}
          </button>
        </div>
      </div>

      {/* Tabs + filters */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 rounded-lg bg-gray-100 p-1 text-sm">
          {[
            { v: 'notes', label: `Notes (${notes.length})` },
            { v: 'resources', label: `Resources (${resources.length})` },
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
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search…"
              className="input pl-9 sm:w-64"
            />
          </div>
          <div className="relative">
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className="input appearance-none pr-8 sm:w-48"
            >
              <option value="">All modules</option>
              {modules.map((m) => (
                <option key={m.id} value={m.id}>{m.code}</option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          </div>
        </div>
      </div>

      {/* Notes list */}
      {tab === 'notes' && (
        <>
          {filteredNotes.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={q || moduleFilter ? 'No matching notes' : 'No notes yet'}
              description={
                q || moduleFilter
                  ? 'Try a different search or module filter.'
                  : 'Create notes for lectures, summaries and formulas.'
              }
              action={
                !q && !moduleFilter ? (
                  <button onClick={openNoteCreate} className="btn-primary">
                    <Plus className="h-4 w-4" /> New note
                  </button>
                ) : null
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {filteredNotes.map((n) => {
                const mod = moduleMap.get(n.module_id)
                return (
                  <div key={n.id} className="card flex flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-semibold text-gray-900">
                            {n.title}
                          </p>
                          {mod && (
                            <span className="badge" style={{ backgroundColor: `${mod.color}20`, color: mod.color }}>
                              {mod.code}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-gray-500 capitalize">
                          {NOTE_CATEGORIES.find((c) => c.value === n.category)?.label ?? n.category}
                          {' · '}
                          {humanizeRelative(n.updated_at)}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          onClick={() => openNoteEdit(n)}
                          className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                          aria-label="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setConfirmDelete({ type: 'note', id: n.id, title: n.title })}
                          className="rounded-md p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-600"
                          aria-label="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    {n.content && (
                      <p className="mt-2 text-sm text-gray-700 line-clamp-5 whitespace-pre-wrap">
                        {n.content}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}

      {/* Resources list */}
      {tab === 'resources' && (
        <>
          {filteredResources.length === 0 ? (
            <EmptyState
              icon={File}
              title={q || moduleFilter ? 'No matching resources' : 'No resources yet'}
              description={
                q || moduleFilter
                  ? 'Try a different search or module filter.'
                  : 'Upload PDFs, Word docs, PowerPoints, images, or save external links.'
              }
              action={
                !q && !moduleFilter ? (
                  <button onClick={openResCreate} className="btn-primary">
                    <Upload className="h-4 w-4" /> Upload resource
                  </button>
                ) : null
              }
            />
          ) : (
            <div className="space-y-2">
              {filteredResources.map((r) => {
                const mod = moduleMap.get(r.module_id)
                const Icon = iconForType(r.type)
                const isLink = r.type === 'link'
                const busy = downloadBusy === r.id
                return (
                  <div key={r.id} className="card p-3">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 shrink-0 rounded-lg bg-brand-50 p-2 text-brand-600">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-medium text-gray-900">
                            {r.title}
                          </p>
                          <span className="badge bg-gray-100 text-gray-600 uppercase">
                            {r.type}
                          </span>
                          {mod && (
                            <span className="badge" style={{ backgroundColor: `${mod.color}20`, color: mod.color }}>
                              {mod.code}
                            </span>
                          )}
                        </div>
                        {isLink && (
                          <p className="mt-0.5 truncate text-xs text-gray-500">
                            {r.external_url}
                          </p>
                        )}
                        {!isLink && r.file_size != null && (
                          <p className="mt-0.5 text-xs text-gray-500">
                            {(r.file_size / 1024 / 1024).toFixed(2)} MB ·{' '}
                            {formatDate(r.created_at)}
                          </p>
                        )}
                        {r.notes && (
                          <p className="mt-1 text-xs text-gray-600">{r.notes}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          onClick={() => downloadResource(r)}
                          disabled={busy}
                          className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                          aria-label={isLink ? 'Open link' : 'Download'}
                        >
                          {isLink
                            ? <ExternalLink className="h-4 w-4" />
                            : <Download className={`h-4 w-4 ${busy ? 'animate-pulse' : ''}`} />}
                        </button>
                        <button
                          onClick={() => openResEdit(r)}
                          className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                          aria-label="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setConfirmDelete({ type: 'resource', id: r.id, title: r.title })}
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

      {/* Note modal */}
      <Modal
        open={noteModal}
        onClose={() => setNoteModal(false)}
        title={noteEditing ? 'Edit note' : 'New note'}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setNoteModal(false)} className="btn-secondary" disabled={noteSaving}>
              <X className="h-4 w-4" /> Cancel
            </button>
            <button type="submit" form="note-form" className="btn-primary" disabled={noteSaving}>
              <Save className="h-4 w-4" /> {noteSaving ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        <form id="note-form" onSubmit={saveNote} className="space-y-4">
          <div>
            <label className="label" htmlFor="n-title">Title</label>
            <input
              id="n-title"
              value={noteForm.title}
              onChange={(e) => setNoteForm((f) => ({ ...f, title: e.target.value }))}
              className="input"
              placeholder="e.g. Recursion — key patterns"
              maxLength={120}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="n-module">Module</label>
              <div className="relative">
                <select
                  id="n-module"
                  value={noteForm.module_id}
                  onChange={(e) => setNoteForm((f) => ({ ...f, module_id: e.target.value }))}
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
              <label className="label" htmlFor="n-category">Category</label>
              <div className="relative">
                <select
                  id="n-category"
                  value={noteForm.category}
                  onChange={(e) => setNoteForm((f) => ({ ...f, category: e.target.value }))}
                  className="input appearance-none pr-8"
                >
                  {NOTE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              </div>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="n-content">Content</label>
            <textarea
              id="n-content"
              value={noteForm.content}
              onChange={(e) => setNoteForm((f) => ({ ...f, content: e.target.value }))}
              className="input min-h-40 font-mono text-sm"
              placeholder="Write your notes here…"
            />
          </div>
          {noteErr && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{noteErr}</span>
            </div>
          )}
        </form>
      </Modal>

      {/* Resource modal */}
      <Modal
        open={resModal}
        onClose={() => setResModal(false)}
        title={resEditing ? 'Edit resource' : 'Upload resource'}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setResModal(false)} className="btn-secondary" disabled={resSaving || uploading}>
              <X className="h-4 w-4" /> Cancel
            </button>
            <button type="submit" form="res-form" className="btn-primary" disabled={resSaving || uploading}>
              <Save className="h-4 w-4" />{' '}
              {uploading ? 'Uploading…' : resSaving ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        <form id="res-form" onSubmit={saveResource} className="space-y-4">
          <div>
            <label className="label" htmlFor="r-title">Title</label>
            <input
              id="r-title"
              value={resForm.title}
              onChange={(e) => setResForm((f) => ({ ...f, title: e.target.value }))}
              className="input"
              maxLength={120}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="r-type">Type</label>
              <div className="relative">
                <select
                  id="r-type"
                  value={resForm.type}
                  onChange={(e) => {
                    setResForm((f) => ({ ...f, type: e.target.value }))
                    setUploadFile(null)
                  }}
                  className="input appearance-none pr-8"
                >
                  {RESOURCE_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="r-module">Module</label>
              <div className="relative">
                <select
                  id="r-module"
                  value={resForm.module_id}
                  onChange={(e) => setResForm((f) => ({ ...f, module_id: e.target.value }))}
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
          </div>

          {resForm.type === 'link' ? (
            <div>
              <label className="label" htmlFor="r-url">URL</label>
              <input
                id="r-url"
                value={resForm.external_url}
                onChange={(e) => setResForm((f) => ({ ...f, external_url: e.target.value }))}
                className="input"
                placeholder="https://…"
                maxLength={500}
              />
            </div>
          ) : (
            <div>
              <label className="label">File</label>
              <div
                onClick={() => fileInputRef.current?.click()}
                className="flex cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 px-3 py-6 text-sm text-gray-600 hover:border-brand-400 hover:bg-brand-50"
              >
                <div className="flex flex-col items-center gap-1 text-center">
                  <Upload className="h-5 w-5 text-brand-600" />
                  {uploadFile ? (
                    <>
                      <p className="font-medium text-gray-900">{uploadFile.name}</p>
                      <p className="text-xs text-gray-500">
                        {(uploadFile.size / 1024 / 1024).toFixed(2)} MB
                      </p>
                    </>
                  ) : resEditing?.storage_path ? (
                    <>
                      <p className="font-medium text-gray-900">
                        File already uploaded
                      </p>
                      <p className="text-xs text-gray-500">
                        Click to replace
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-medium text-gray-900">
                        Click to choose a file
                      </p>
                      <p className="text-xs text-gray-500">
                        Max {MAX_FILE_MB} MB · PDF, Word, PPT, image
                      </p>
                    </>
                  )}
                </div>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept={
                  RESOURCE_TYPES.find((t) => t.value === resForm.type)?.accept ?? '*'
                }
                onChange={handleFilePick}
                className="hidden"
              />
            </div>
          )}

          <div>
            <label className="label" htmlFor="r-notes">Notes</label>
            <textarea
              id="r-notes"
              value={resForm.notes}
              onChange={(e) => setResForm((f) => ({ ...f, notes: e.target.value }))}
              className="input min-h-16"
              placeholder="Optional"
              maxLength={500}
            />
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-xs text-brand-700">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Files are stored privately in Supabase Storage. Only your signed-in
              account can access them. Downloads use short-lived signed URLs.
            </span>
          </div>

          {resErr && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{resErr}</span>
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
          {confirmDelete?.type === 'resource' &&
            ' Any uploaded file will also be permanently removed.'}{' '}
          This cannot be undone.
        </p>
      </Modal>
    </div>
  )
}