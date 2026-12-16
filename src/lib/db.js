// Data-access layer. Every function throws on Supabase errors so the caller
// can `try/catch` and surface real messages. RLS filters reads automatically;
// inserts always set user_id explicitly via currentUserId().

import { supabase } from './supabase'

async function currentUserId() {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  const id = data?.session?.user?.id
  if (!id) throw new Error('Not authenticated')
  return id
}

// ===========================================================================
// PROFILE + PREFERENCES
// ===========================================================================
export async function getProfile() {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).single()
  if (error) throw error
  return data
}

export async function updateProfile(patch) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('profiles').update(patch).eq('id', uid).select().single()
  if (error) throw error
  return data
}

export async function getPreferences() {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('preferences').select('*').eq('user_id', uid).single()
  if (error) throw error
  return data
}

export async function updatePreferences(patch) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('preferences').update(patch).eq('user_id', uid).select().single()
  if (error) throw error
  return data
}

// ===========================================================================
// ACADEMIC YEARS
// ===========================================================================
export async function listAcademicYears() {
  const { data, error } = await supabase.from('academic_years').select('*').order('year', { ascending: false })
  if (error) throw error
  return data
}

export async function getActiveYear() {
  const { data, error } = await supabase.from('academic_years').select('*').eq('is_active', true).maybeSingle()
  if (error) throw error
  return data
}

export async function createAcademicYear(year) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('academic_years').insert({ user_id: uid, year }).select().single()
  if (error) throw error
  return data
}

export async function setActiveYear(id) {
  const uid = await currentUserId()
  await supabase.from('academic_years').update({ is_active: false }).eq('user_id', uid)
  const { data, error } = await supabase.from('academic_years').update({ is_active: true }).eq('id', id).select().single()
  if (error) throw error
  return data
}

// ===========================================================================
// SEMESTERS
// ===========================================================================
export async function listSemesters(academicYearId) {
  const q = supabase.from('semesters').select('*').order('number')
  if (academicYearId) q.eq('academic_year_id', academicYearId)
  const { data, error } = await q
  if (error) throw error
  return data
}

export async function createSemester(payload) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('semesters').insert({ ...payload, user_id: uid }).select().single()
  if (error) throw error
  return data
}

export async function updateSemester(id, patch) {
  const { data, error } = await supabase.from('semesters').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteSemester(id) {
  const { error } = await supabase.from('semesters').delete().eq('id', id)
  if (error) throw error
}

// ===========================================================================
// MODULES
// ===========================================================================
export async function listModules(semesterId) {
  const q = supabase.from('modules').select('*').order('code')
  if (semesterId) q.eq('semester_id', semesterId)
  const { data, error } = await q
  if (error) throw error
  return data
}

export async function listAllModules() {
  const { data, error } = await supabase.from('modules').select('*').order('code')
  if (error) throw error
  return data
}

export async function createModule(payload) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('modules').insert({ ...payload, user_id: uid }).select().single()
  if (error) throw error
  return data
}

export async function updateModule(id, patch) {
  const { data, error } = await supabase.from('modules').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteModule(id) {
  const { error } = await supabase.from('modules').delete().eq('id', id)
  if (error) throw error
}

// ===========================================================================
// ASSESSMENTS
// ===========================================================================
export async function listAssessments(moduleId) {
  const q = supabase.from('assessments').select('*').order('due_date', { ascending: true })
  if (moduleId) q.eq('module_id', moduleId)
  const { data, error } = await q
  if (error) throw error
  return data
}

export async function listAllAssessments() {
  const { data, error } = await supabase.from('assessments').select('*').order('due_date', { ascending: true })
  if (error) throw error
  return data
}

export async function createAssessment(payload) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('assessments').insert({ ...payload, user_id: uid }).select().single()
  if (error) throw error
  return data
}

export async function updateAssessment(id, patch) {
  const { data, error } = await supabase.from('assessments').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteAssessment(id) {
  const { error } = await supabase.from('assessments').delete().eq('id', id)
  if (error) throw error
}

// ===========================================================================
// STUDY SESSIONS
// ===========================================================================
export async function listStudySessions({ from, to, moduleId, kind } = {}) {
  let q = supabase.from('study_sessions').select('*').order('scheduled_start', { ascending: true })
  if (from) q = q.gte('scheduled_start', from)
  if (to) q = q.lte('scheduled_start', to)
  if (moduleId) q = q.eq('module_id', moduleId)
  if (kind) q = q.eq('kind', kind)
  const { data, error } = await q
  if (error) throw error
  return data
}

export async function createStudySession(payload) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('study_sessions').insert({ ...payload, user_id: uid }).select().single()
  if (error) throw error
  return data
}

export async function updateStudySession(id, patch) {
  const { data, error } = await supabase.from('study_sessions').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteStudySession(id) {
  const { error } = await supabase.from('study_sessions').delete().eq('id', id)
  if (error) throw error
}

// ===========================================================================
// ASSIGNMENTS
// ===========================================================================
export async function listAssignments({ moduleId } = {}) {
  let q = supabase.from('assignments').select('*').order('due_date', { ascending: true, nullsFirst: false })
  if (moduleId) q = q.eq('module_id', moduleId)
  const { data, error } = await q
  if (error) throw error
  return data
}

export async function createAssignment(payload) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('assignments').insert({ ...payload, user_id: uid }).select().single()
  if (error) throw error
  return data
}

export async function updateAssignment(id, patch) {
  const { data, error } = await supabase.from('assignments').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteAssignment(id) {
  const { error } = await supabase.from('assignments').delete().eq('id', id)
  if (error) throw error
}

// ===========================================================================
// EXAMINATIONS
// ===========================================================================
export async function listExaminations() {
  const { data, error } = await supabase.from('examinations').select('*').order('exam_date')
  if (error) throw error
  return data
}

export async function createExamination(payload) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('examinations').insert({ ...payload, user_id: uid }).select().single()
  if (error) throw error
  return data
}

export async function updateExamination(id, patch) {
  const { data, error } = await supabase.from('examinations').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteExamination(id) {
  const { error } = await supabase.from('examinations').delete().eq('id', id)
  if (error) throw error
}

// ===========================================================================
// REVISION TASKS
// ===========================================================================
export async function listRevisionTasks(moduleId) {
  const q = supabase.from('revision_tasks').select('*').order('created_at', { ascending: false })
  if (moduleId) q.eq('module_id', moduleId)
  const { data, error } = await q
  if (error) throw error
  return data
}

export async function createRevisionTask(payload) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('revision_tasks').insert({ ...payload, user_id: uid }).select().single()
  if (error) throw error
  return data
}

export async function updateRevisionTask(id, patch) {
  const { data, error } = await supabase.from('revision_tasks').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteRevisionTask(id) {
  const { error } = await supabase.from('revision_tasks').delete().eq('id', id)
  if (error) throw error
}

// ===========================================================================
// NOTES
// ===========================================================================
export async function listNotes(moduleId) {
  const q = supabase.from('notes').select('*').order('updated_at', { ascending: false })
  if (moduleId) q.eq('module_id', moduleId)
  const { data, error } = await q
  if (error) throw error
  return data
}

export async function createNote(payload) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('notes').insert({ ...payload, user_id: uid }).select().single()
  if (error) throw error
  return data
}

export async function updateNote(id, patch) {
  const { data, error } = await supabase.from('notes').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteNote(id) {
  const { error } = await supabase.from('notes').delete().eq('id', id)
  if (error) throw error
}

// ===========================================================================
// RESOURCES + STORAGE
// ===========================================================================
export async function listResources(moduleId) {
  const q = supabase.from('resources').select('*').order('created_at', { ascending: false })
  if (moduleId) q.eq('module_id', moduleId)
  const { data, error } = await q
  if (error) throw error
  return data
}

export async function createResource(payload) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('resources').insert({ ...payload, user_id: uid }).select().single()
  if (error) throw error
  return data
}

export async function updateResource(id, patch) {
  const { data, error } = await supabase.from('resources').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteResource(id) {
  const { error } = await supabase.from('resources').delete().eq('id', id)
  if (error) throw error
}

export async function uploadResourceFile(file) {
  const uid = await currentUserId()
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
  const path = `${uid}/${Date.now()}-${safeName}`
  const { error } = await supabase.storage
    .from('resources')
    .upload(path, file, { upsert: false, contentType: file.type })
  if (error) throw error
  return { path, size: file.size }
}

export async function getResourceSignedUrl(storagePath) {
  const { data, error } = await supabase.storage
    .from('resources')
    .createSignedUrl(storagePath, 60 * 60) // 1 hour
  if (error) throw error
  return data.signedUrl
}

export async function deleteResourceFile(storagePath) {
  const { error } = await supabase.storage.from('resources').remove([storagePath])
  if (error) throw error
}

// ===========================================================================
// GOALS
// ===========================================================================
export async function listGoals() {
  const { data, error } = await supabase.from('goals').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return data
}

export async function createGoal(payload) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('goals').insert({ ...payload, user_id: uid }).select().single()
  if (error) throw error
  return data
}

export async function updateGoal(id, patch) {
  const { data, error } = await supabase.from('goals').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteGoal(id) {
  const { error } = await supabase.from('goals').delete().eq('id', id)
  if (error) throw error
}

// ===========================================================================
// PERSONAL TASKS
// ===========================================================================
export async function listPersonalTasks() {
  const { data, error } = await supabase.from('personal_tasks').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return data
}

export async function createPersonalTask(payload) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('personal_tasks').insert({ ...payload, user_id: uid }).select().single()
  if (error) throw error
  return data
}

export async function updatePersonalTask(id, patch) {
  const { data, error } = await supabase.from('personal_tasks').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deletePersonalTask(id) {
  const { error } = await supabase.from('personal_tasks').delete().eq('id', id)
  if (error) throw error
}

// ===========================================================================
// NOTIFICATIONS
// ===========================================================================
export async function listNotifications() {
  const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(50)
  if (error) throw error
  return data
}

export async function createNotification(payload) {
  const uid = await currentUserId()
  const { data, error } = await supabase.from('notifications').insert({ ...payload, user_id: uid }).select().single()
  if (error) throw error
  return data
}

export async function markNotificationRead(id) {
  const { error } = await supabase.from('notifications').update({ read: true }).eq('id', id)
  if (error) throw error
}

export async function markAllNotificationsRead() {
  const uid = await currentUserId()
  const { error } = await supabase.from('notifications').update({ read: true }).eq('user_id', uid).eq('read', false)
  if (error) throw error
}

export async function deleteNotification(id) {
  const { error } = await supabase.from('notifications').delete().eq('id', id)
  if (error) throw error
}