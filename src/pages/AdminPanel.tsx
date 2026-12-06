import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import CSVImport from '../components/import/CSVImport'
import SeasonManager from '../components/admin/SeasonManager'
import Schedule from './Schedule'
import { generateReportCardPDF } from '../components/report/ReportCardPDF'
import { sendReportCardEmail } from '../lib/email'
import { fundamentalzTemplates, freestylerzTemplates } from '../data/defaultTemplates'
import type { Athlete, Coach } from '../types'

// Merge the program template's full skill list with the recorded skill_scores so
// admins can score skills the coach left unrecorded. Recorded skills keep their
// scores; unrecorded toggle skills (training-/program-) default to null, regular
// skills default to 0 (matching SkillEvaluator's defaults). Each merged entry
// carries a display-only `category` field used for grouping in the review modal.
function buildMergedScores(evaluation: any): any[] {
  const templates = evaluation.program_type === 'fundamentalz'
    ? fundamentalzTemplates
    : freestylerzTemplates
  const recorded: any[] = evaluation.skill_scores || []
  const isFreestylerz = evaluation.program_type !== 'fundamentalz'
  const isToggleId = (id: string) => id.startsWith('training-') || id.startsWith('program-')
  // Project rule: 'Spinning on Snow' must never appear for Freestylerz
  const isExcluded = (id: string) => isFreestylerz && id === 'freeski-spinning'

  const merged: any[] = []
  const seen = new Set<string>()
  for (const template of templates) {
    for (const skill of template.skills) {
      if (isExcluded(skill.id)) continue
      seen.add(skill.id)
      const existing = recorded.find(s => s.skill_id === skill.id)
      merged.push(existing
        ? { ...existing, skill_name: existing.skill_name || skill.name, category: template.name }
        : { skill_id: skill.id, skill_name: skill.name, score: isToggleId(skill.id) ? null : 0, notes: '', category: template.name })
    }
  }
  // Preserve any recorded skills not present in the current template (legacy data)
  for (const s of recorded) {
    if (!seen.has(s.skill_id) && !isExcluded(s.skill_id)) {
      merged.push({ ...s })
    }
  }
  return merged
}

interface ReportCard {
  id: string
  evaluation_id: string
  athlete_id: string
  coach_id: string
  status: 'pending' | 'approved' | 'rejected' | 'sent'
  admin_notes?: string
  sent_to_parents: boolean
  sent_at?: string
  created_at: string
  athlete_name?: string
  coach_name?: string
}

export default function AdminPanel() {
  const { coach } = useAuth()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState<'athletes' | 'coaches' | 'import' | 'report-cards' | 'evaluations' | 'seasons' | 'schedule'>('import')
  const [athletes, setAthletes] = useState<Athlete[]>([])
  const [coaches, setCoaches] = useState<Coach[]>([])
  const [updatingAdminCoachId, setUpdatingAdminCoachId] = useState<string | null>(null)
  const [adminRoleNotice, setAdminRoleNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [reportCards, setReportCards] = useState<ReportCard[]>([])
  const [evaluations, setEvaluations] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedAthletes, setSelectedAthletes] = useState<Set<string>>(new Set())
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [selectedReportCard, setSelectedReportCard] = useState<ReportCard | null>(null)
  const [selectedEvaluation, setSelectedEvaluation] = useState<any>(null)
  const [adminNotes, setAdminNotes] = useState('')
  const [editableScores, setEditableScores] = useState<any[]>([])
  const [editableNotes, setEditableNotes] = useState('')
  const [editableAthleteName, setEditableAthleteName] = useState('')
  const [editableCoachName, setEditableCoachName] = useState('')
  const [editableGroupName, setEditableGroupName] = useState('')
  const [previewReportCard, setPreviewReportCard] = useState<ReportCard | null>(null)
  const [previewEvaluation, setPreviewEvaluation] = useState<any>(null)
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null)

  // Set of athlete IDs that have at least one evaluation (any coach, any status)
  const athletesWithReports = new Set(evaluations.map(e => e.athlete_id))

  useEffect(() => {
    if (!coach?.is_admin) {
      navigate('/')
      return
    }
    loadData()
  }, [coach, navigate])

  async function loadData() {
    setLoading(true)
    
    // Load all athletes
    const { data: athletesData } = await supabase
      .from('athletes')
      .select('*')
      .eq('is_demo', false)
      .order('full_name')
    
    if (athletesData) setAthletes(athletesData)

    // Load all coaches
    const { data: coachesData } = await supabase
      .from('coaches')
      .select('*')
      .order('full_name')
    
    if (coachesData) setCoaches(coachesData)
    
    // Load report cards for review
    const { data: reportCardsData } = await supabase
      .from('report_cards')
      .select('*')
      .eq('is_demo', false)
      .order('created_at', { ascending: false })
    
    if (reportCardsData) {
      // Enrich with athlete and coach names
      const enrichedReportCards = reportCardsData.map((rc: ReportCard) => ({
        ...rc,
        athlete_name: athletesData?.find(a => a.id === rc.athlete_id)?.full_name || 'Unknown',
        coach_name: coachesData?.find(c => c.id === rc.coach_id)?.full_name || 'Unknown'
      }))
      setReportCards(enrichedReportCards)
    }
    
    // Load all evaluations
    const { data: evaluationsData } = await supabase
      .from('evaluations')
      .select('*')
      .eq('is_demo', false)
      .order('created_at', { ascending: false })
    
    if (evaluationsData) {
      // Enrich with athlete and coach names
      const enrichedEvaluations = evaluationsData.map((ev: any) => ({
        ...ev,
        athlete_name: athletesData?.find(a => a.id === ev.athlete_id)?.full_name || 'Unknown',
        coach_name: coachesData?.find(c => c.id === ev.coach_id)?.full_name || 'Unknown'
      }))
      setEvaluations(enrichedEvaluations)
    }
    
    setLoading(false)
  }

  async function approveReportCard(reportCardId: string) {
    await supabase
      .from('report_cards')
      .update({ 
        status: 'approved',
        admin_notes: adminNotes,
        updated_at: new Date().toISOString()
      })
      .eq('id', reportCardId)
    
    setSelectedReportCard(null)
    setAdminNotes('')
    loadData()
  }

  async function rejectReportCard(reportCardId: string) {
    await supabase
      .from('report_cards')
      .update({ 
        status: 'rejected',
        admin_notes: adminNotes,
        updated_at: new Date().toISOString()
      })
      .eq('id', reportCardId)
    
    setSelectedReportCard(null)
    setAdminNotes('')
    loadData()
  }

  async function unrejectReportCard(reportCardId: string) {
    await supabase
      .from('report_cards')
      .update({
        status: 'pending',
        updated_at: new Date().toISOString()
      })
      .eq('id', reportCardId)

    loadData()
  }

  async function sendReportCard(reportCardId: string) {
    // Fetch the report card with evaluation details
    const { data: reportCard } = await supabase
      .from('report_cards')
      .select('*, evaluation:evaluation_id(*)')
      .eq('id', reportCardId)
      .single()
    
    if (!reportCard) {
      alert('Report card not found')
      return
    }

    // Get athlete details
    const athlete = athletes.find(a => a.id === reportCard.athlete_id)
    const coach = coaches.find(c => c.id === reportCard.coach_id)
    
    if (!athlete || !coach) {
      alert('Athlete or coach information not found')
      return
    }

    // Check if athlete has parent email
    const parentEmail = athlete.metadata?.parent_email || athlete.email
    if (!parentEmail) {
      alert('No parent email on file for this athlete. Please add a parent email before sending.')
      return
    }

    // Generate PDF as base64
    const pdfDataUrl = await generateReportCardPDF({
      athlete,
      coachName: coach.full_name,
      skillScores: reportCard.evaluation?.skill_scores || [],
      notes: reportCard.evaluation?.notes || '',
      season: '2025/26',
      date: new Date().toLocaleDateString(),
      groupName: reportCard.evaluation?.group_name,
      programType: reportCard.evaluation?.program_type,
      categoryNotes: reportCard.evaluation?.category_notes
    })
    // Extract base64 content for email (remove data URL prefix)
    const pdfBase64 = pdfDataUrl.split(',')[1]

    // Send email
    const emailResult = await sendReportCardEmail({
      to: parentEmail,
      athleteName: athlete.full_name,
      coachName: coach.full_name,
      pdfBase64,
      season: '2025/26'
    })

    if (!emailResult.success) {
      alert('Failed to send email: ' + emailResult.error)
      return
    }

    // Mark as sent
    await supabase
      .from('report_cards')
      .update({ 
        status: 'sent',
        sent_to_parents: true,
        sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .eq('id', reportCardId)
    
    alert(`Report card sent successfully to ${parentEmail}!`)
    loadData()
  }

  async function loadReportCardPreview(reportCard: ReportCard) {
    if (!reportCard.evaluation_id) {
      alert('No evaluation associated with this report card')
      return
    }

    // Fetch the full evaluation data
    const { data: evaluation, error } = await supabase
      .from('evaluations')
      .select('*')
      .eq('id', reportCard.evaluation_id)
      .single()
    
    if (error) {
      console.error('Error loading evaluation:', error)
      alert('Could not load evaluation data. Please try again.')
      return
    }
    
    if (evaluation) {
      setPreviewEvaluation(evaluation)
      setPreviewReportCard(reportCard)
      
      // Generate PDF preview
      const athlete = athletes.find(a => a.id === reportCard.athlete_id)
      const coach = coaches.find(c => c.id === reportCard.coach_id)
      
      if (athlete && coach) {
        try {
          const pdfBase64 = await generateReportCardPDF({
            athlete,
            coachName: coach.full_name,
            skillScores: evaluation.skill_scores || [],
            notes: evaluation.notes || '',
            season: '2025/26',
            date: new Date().toLocaleDateString(),
            groupName: evaluation.group_name,
            programType: evaluation.program_type,
            categoryNotes: evaluation.category_notes
          })
          // Convert data URL to blob URL for better iframe compatibility
          const byteString = atob(pdfBase64.split(',')[1])
          const mimeString = pdfBase64.split(',')[0].split(':')[1].split(';')[0]
          const ab = new ArrayBuffer(byteString.length)
          const ia = new Uint8Array(ab)
          for (let i = 0; i < byteString.length; i++) {
            ia[i] = byteString.charCodeAt(i)
          }
          const blob = new Blob([ab], { type: mimeString })
          const blobUrl = URL.createObjectURL(blob)
          console.log('Blob URL created:', blobUrl)
          setPdfPreviewUrl(blobUrl)
        } catch (e) {
          console.error('PDF generation error:', e)
          alert('Failed to generate PDF preview')
        }
      }
    } else {
      alert('Evaluation not found')
    }
  }

  async function openReviewModal(reportCard: ReportCard) {
    if (!reportCard.evaluation_id) {
      alert('No evaluation associated with this report card')
      return
    }

    const { data: evaluation, error } = await supabase
      .from('evaluations')
      .select('*')
      .eq('id', reportCard.evaluation_id)
      .single()
    
    if (error || !evaluation) {
      console.error('Error loading evaluation:', error)
      alert('Could not load evaluation data. Please try again.')
      return
    }
    
    setSelectedReportCard(reportCard)
    setSelectedEvaluation(evaluation)
        setEditableScores(buildMergedScores(evaluation))
        setEditableNotes(evaluation.notes || '')
        setAdminNotes(reportCard.admin_notes || '')
        setEditableAthleteName(reportCard.athlete_name || '')
        setEditableCoachName(reportCard.coach_name || '')
        setEditableGroupName(evaluation.group_name || '')
  }

  async function updateEvaluationAndApprove() {
    if (!selectedReportCard || !selectedEvaluation) return

    // Match SkillEvaluator's convention: drop still-unscored (null) skills, and
    // strip the display-only `category` field before persisting
    const scoresToSave = editableScores
      .filter((s: any) => s.score !== null)
      .map((s: any) => {
        const copy = { ...s }
        delete copy.category
        return copy
      })

    // Update the evaluation with admin edits
    const { error: evalError } = await supabase
      .from('evaluations')
      .update({
        skill_scores: scoresToSave,
        notes: editableNotes,
        group_name: editableGroupName,
        updated_at: new Date().toISOString()
      })
      .eq('id', selectedEvaluation.id)

    if (evalError) {
      alert('Error updating evaluation: ' + evalError.message)
      return
    }

    // Update athlete name if changed
    if (editableAthleteName !== selectedReportCard.athlete_name) {
      await supabase
        .from('athletes')
        .update({ full_name: editableAthleteName })
        .eq('id', selectedReportCard.athlete_id)
    }

    // Update coach name if changed
    if (editableCoachName !== selectedReportCard.coach_name) {
      await supabase
        .from('coaches')
        .update({ full_name: editableCoachName })
        .eq('id', selectedReportCard.coach_id)
    }

    // Approve the report card
    await approveReportCard(selectedReportCard.id)
    
    // Clear state
    setSelectedReportCard(null)
    setSelectedEvaluation(null)
    setEditableScores([])
    setEditableNotes('')
  }

  async function toggleAdminStatus(coachId: string, currentStatus: boolean) {
    if (updatingAdminCoachId) return
    setUpdatingAdminCoachId(coachId)
    setAdminRoleNotice(null)
    try {
      const { data, error } = await supabase
        .from('coaches')
        .update({ is_admin: !currentStatus })
        .eq('id', coachId)
        .select('id, is_admin')
        .single()
      if (error) throw error
      setCoaches((current) => current.map((item) => item.id === coachId ? { ...item, is_admin: data.is_admin } : item))
      setAdminRoleNotice({ type: 'success', text: `${coaches.find((item) => item.id === coachId)?.full_name || 'Coach'} is ${data.is_admin ? 'now an admin' : 'no longer an admin'}. Their permissions update when they sign in again.` })
    } catch (error) {
      setAdminRoleNotice({ type: 'error', text: error instanceof Error ? error.message : 'Could not update admin privileges.' })
    } finally {
      setUpdatingAdminCoachId(null)
    }
  }

  async function toggleCoachArchive(coachId: string, archived: boolean) {
    if (updatingAdminCoachId) return
    setUpdatingAdminCoachId(coachId)
    setAdminRoleNotice(null)
    try {
      const { error } = await supabase.from('coaches').update({ is_archived: !archived, archived_at: archived ? null : new Date().toISOString() }).eq('id', coachId)
      if (error) throw error
      setCoaches((current) => current.map((item) => item.id === coachId ? { ...item, is_archived: !archived } : item))
      setAdminRoleNotice({ type: 'success', text: `${coaches.find((item) => item.id === coachId)?.full_name || 'Coach'} ${archived ? 'restored' : 'archived'}. Their evaluation history is preserved.` })
    } catch (error) {
      setAdminRoleNotice({ type: 'error', text: error instanceof Error ? error.message : 'Could not update coach status.' })
    } finally {
      setUpdatingAdminCoachId(null)
    }
  }

  async function archiveAthlete(athleteId: string) {
    if (!confirm('Archive this athlete profile? Their evaluation history will stay available.')) return
    const { error } = await supabase.from('athletes').update({ is_archived: true, archived_at: new Date().toISOString() }).eq('id', athleteId)
    if (error) alert(`Could not archive athlete: ${error.message}`)
    else loadData()
  }

  async function deleteAthlete(athlete: Athlete) {
    if (!confirm(`Permanently delete ${athlete.full_name}? This removes their season and roster entries. Athletes with evaluation history must be archived instead.`)) return
    const { error } = await supabase.rpc('admin_delete_athlete', { p_athlete_id: athlete.id })
    if (error) {
      alert(`Could not delete athlete: ${error.message}`)
      return
    }
    setSelectedAthletes((current) => {
      const next = new Set(current)
      next.delete(athlete.id)
      return next
    })
    await loadData()
  }

  async function deleteReportCard(reportCardId: string) {
    if (!confirm('Are you sure you want to delete this report card?')) return

    // NOTE: An admin DELETE RLS policy is required on the report_cards table
    // in Supabase for this to work. Without it, the delete will be silently
    // blocked by Row Level Security.
    const { error, count } = await supabase
      .from('report_cards')
      .delete({ count: 'exact' })
      .eq('id', reportCardId)

    if (error) {
      console.error('Error deleting report card:', error)
      alert('Error deleting report card: ' + error.message)
      return
    }

    if (count === 0) {
      console.error('Delete returned 0 rows — likely blocked by RLS. Ensure an admin DELETE policy exists on report_cards.')
      alert('Could not delete report card. It may be blocked by a security policy.')
      return
    }

    loadData()
  }

  function toggleAthleteSelection(athleteId: string) {
    const newSelected = new Set(selectedAthletes)
    if (newSelected.has(athleteId)) {
      newSelected.delete(athleteId)
    } else {
      newSelected.add(athleteId)
    }
    setSelectedAthletes(newSelected)
  }

  function selectAllAthletes() {
    if (selectedAthletes.size === athletes.length) {
      setSelectedAthletes(new Set())
    } else {
      setSelectedAthletes(new Set(athletes.map(a => a.id)))
    }
  }

  async function archiveSelectedAthletes() {
    if (selectedAthletes.size === 0) return
    
    const { error } = await supabase
      .from('athletes')
      .update({ is_archived: true, archived_at: new Date().toISOString() })
      .in('id', Array.from(selectedAthletes))
    
    if (error) {
      alert('Error archiving athletes: ' + error.message)
    } else {
      setSelectedAthletes(new Set())
      setShowDeleteConfirm(false)
      loadData()
    }
  }

  if (!coach?.is_admin) {
    return (
      <div className="p-8 text-center">
        <h1 className="text-2xl font-bold text-red-600">Access Denied</h1>
        <p className="text-gray-600 mt-2">You do not have admin privileges.</p>
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-8">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-2">Admin Panel</h1>
        <p className="text-gray-500 mb-6">Manage athletes, coaches, schedules, and system settings</p>

        {/* Tabs */}
        <div className="border-b border-gray-200 mb-6">
          <nav className="flex flex-wrap gap-x-4 gap-y-1">
            <button
              onClick={() => setActiveTab('import')}
              className={`py-2 px-1 border-b-2 font-medium text-sm whitespace-nowrap ${
                activeTab === 'import'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              Import Athletes
            </button>
            <button
              onClick={() => setActiveTab('athletes')}
              className={`py-2 px-1 border-b-2 font-medium text-sm whitespace-nowrap ${
                activeTab === 'athletes'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              All Athletes ({athletes.length})
            </button>
            <button
              onClick={() => setActiveTab('coaches')}
              className={`py-2 px-1 border-b-2 font-medium text-sm whitespace-nowrap ${
                activeTab === 'coaches'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              Coaches ({coaches.length})
            </button>
            <button
              onClick={() => setActiveTab('report-cards')}
              className={`py-2 px-1 border-b-2 font-medium text-sm whitespace-nowrap ${
                activeTab === 'report-cards'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              Report Cards ({reportCards.filter(rc => rc.status === 'pending').length})
            </button>
            <button
              onClick={() => setActiveTab('evaluations')}
              className={`py-2 px-1 border-b-2 font-medium text-sm whitespace-nowrap ${
                activeTab === 'evaluations'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              Evaluations ({evaluations.length})
            </button>
            <button
              onClick={() => setActiveTab('seasons')}
              className={`py-2 px-1 border-b-2 font-medium text-sm whitespace-nowrap ${
                activeTab === 'seasons'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              Seasons
            </button>
            <button
              onClick={() => setActiveTab('schedule')}
              className={`py-2 px-1 border-b-2 font-medium text-sm whitespace-nowrap ${
                activeTab === 'schedule'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              Schedule
            </button>
          </nav>
        </div>

        {activeTab === 'seasons' && <SeasonManager />}
        {activeTab === 'schedule' && <Schedule embedded coaches={coaches} />}

        {/* Import Tab */}
        {activeTab === 'import' && (
          <div>
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
              <h3 className="font-medium text-blue-900 mb-2">Admin Import Only</h3>
              <p className="text-sm text-blue-700">
                Import athletes into the active season. Returning athletes are matched to their existing profile, and coaches add this season’s athletes to their own rosters.
              </p>
            </div>
            <CSVImport 
              onImportComplete={() => {
                loadData()
                setActiveTab('athletes')
              }}
              onCancel={() => {}}
            />
          </div>
        )}

        {/* Athletes Tab */}
        {activeTab === 'athletes' && (
          <div>
            {loading ? (
              <div className="text-center py-8">Loading...</div>
            ) : athletes.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-lg shadow">
                <p className="text-gray-500">No athletes in the system yet.</p>
                <button
                  onClick={() => setActiveTab('import')}
                  className="mt-4 py-2 px-4 bg-blue-600 text-white rounded hover:bg-blue-700"
                >
                  Import Athletes
                </button>
              </div>
            ) : (
              <div className="bg-white rounded-lg shadow overflow-hidden">
                {/* Bulk Actions Bar */}
                <div className="px-4 md:px-6 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedAthletes.size === athletes.length && athletes.length > 0}
                        onChange={selectAllAthletes}
                        className="h-4 w-4 text-blue-600 rounded border-gray-300"
                      />
                      <span className="text-sm text-gray-700">
                        {selectedAthletes.size === 0 
                          ? 'Select All' 
                          : `${selectedAthletes.size} selected`}
                      </span>
                    </label>
                  </div>
                  {selectedAthletes.size > 0 && (
                    <button
                      onClick={() => setShowDeleteConfirm(true)}
                      className="py-1.5 px-4 bg-red-600 text-white text-sm rounded hover:bg-red-700"
                    >
                      Archive Selected
                    </button>
                  )}
                </div>

                {/* Desktop Table */}
                <table className="hidden md:table min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-10"></th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Email</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date of Birth</th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {athletes.map((athlete) => (
                      <tr key={athlete.id} className={selectedAthletes.has(athlete.id) ? 'bg-blue-50' : ''}>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={selectedAthletes.has(athlete.id)}
                            onChange={() => toggleAthleteSelection(athlete.id)}
                            className="h-4 w-4 text-blue-600 rounded border-gray-300"
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                          {athlete.full_name}
                          {athletesWithReports.has(athlete.id) && (
                            <svg className="w-5 h-5 text-green-600 inline-block ml-1.5" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                            </svg>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {athlete.email || '-'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {athlete.date_of_birth || '-'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                          <button
                            onClick={() => archiveAthlete(athlete.id)}
                            className="mr-4 text-amber-700 hover:text-amber-900"
                          >
                            Archive
                          </button>
                          <button onClick={() => deleteAthlete(athlete)} className="text-red-600 hover:text-red-900">Delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Mobile Card Layout */}
                <div className="md:hidden divide-y divide-gray-200">
                  {athletes.map((athlete) => (
                    <div key={athlete.id} className={`p-4 ${selectedAthletes.has(athlete.id) ? 'bg-blue-50' : 'bg-white'}`}>
                      <div className="flex items-start gap-3 mb-3">
                        <input
                          type="checkbox"
                          checked={selectedAthletes.has(athlete.id)}
                          onChange={() => toggleAthleteSelection(athlete.id)}
                          className="h-4 w-4 text-blue-600 rounded border-gray-300 mt-1"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-900 break-words">
                            {athlete.full_name}
                            {athletesWithReports.has(athlete.id) && (
                              <svg className="w-5 h-5 text-green-600 inline-block ml-1.5" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                              </svg>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="space-y-2 pl-7">
                        <div className="flex flex-col">
                          <span className="text-xs text-gray-500 uppercase tracking-wider">Email</span>
                          <span className="text-sm text-gray-700 break-words">{athlete.email || '-'}</span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs text-gray-500 uppercase tracking-wider">Date of Birth</span>
                          <span className="text-sm text-gray-700">{athlete.date_of_birth || '-'}</span>
                        </div>
                      </div>
                      <div className="mt-3 pl-7">
                        <button
                          onClick={() => archiveAthlete(athlete.id)}
                          className="w-full py-2.5 px-4 bg-amber-50 text-amber-800 text-sm font-medium rounded hover:bg-amber-100 min-h-[44px]"
                        >
                          Archive
                        </button>
                        <button onClick={() => deleteAthlete(athlete)} className="mt-2 w-full py-2.5 px-4 bg-red-50 text-red-700 text-sm font-medium rounded hover:bg-red-100 min-h-[44px]">Delete</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Coaches Tab */}
        {activeTab === 'coaches' && (
          <div>
            {adminRoleNotice && <p role="status" className={`mb-4 rounded-lg border px-4 py-3 text-sm ${adminRoleNotice.type === 'success' ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{adminRoleNotice.text}</p>}
            {loading ? (
              <div className="text-center py-8">Loading...</div>
            ) : (
              <div className="bg-white rounded-lg shadow overflow-hidden">
                {/* Desktop Table */}
                <table className="hidden md:table min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Email</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Admin</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Joined</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Access</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {coaches.map((c) => (
                      <tr key={c.id}>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                          {c.full_name}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {c.email}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          <button
                            onClick={() => toggleAdminStatus(c.id, c.is_admin || false)}
                            disabled={updatingAdminCoachId !== null}
                            aria-label={`${c.is_admin ? 'Remove admin privileges from' : 'Make'} ${c.full_name} ${c.is_admin ? '' : 'an admin'}`}
                            title={c.is_admin ? 'Click to remove admin privileges' : 'Click to make this coach an admin'}
                            className={`px-2 py-1 rounded text-xs font-medium disabled:cursor-wait disabled:opacity-60 ${
                              c.is_admin
                                ? 'bg-green-100 text-green-800'
                                : 'bg-gray-100 text-gray-800'
                            }`}
                          >
                            {updatingAdminCoachId === c.id ? 'Saving…' : c.is_admin ? 'Yes' : 'No'}
                          </button>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {c.is_archived ? 'Archived' : 'Active'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {new Date(c.created_at).toLocaleDateString()}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap"><button onClick={() => void toggleCoachArchive(c.id, !!c.is_archived)} disabled={updatingAdminCoachId !== null} className="text-sm font-semibold text-slate-700 underline disabled:opacity-50">{updatingAdminCoachId === c.id ? 'Saving…' : c.is_archived ? 'Restore coach' : 'Archive coach'}</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Mobile Card Layout */}
                <div className="md:hidden divide-y divide-gray-200">
                  {coaches.map((c) => (
                    <div key={c.id} className="p-4 bg-white">
                      <div className="mb-3">
                        <p className="text-sm font-medium text-gray-900 break-words">{c.full_name}</p>
                      </div>
                      <div className="space-y-2">
                        <div className="flex flex-col">
                          <span className="text-xs text-gray-500 uppercase tracking-wider">Status</span>
                          <span className="text-sm text-gray-700">{c.is_archived ? 'Archived' : 'Active'}</span>
                          <button onClick={() => void toggleCoachArchive(c.id, !!c.is_archived)} disabled={updatingAdminCoachId !== null} className="mt-1 min-h-[40px] w-fit text-sm font-semibold text-slate-700 underline disabled:opacity-50">{updatingAdminCoachId === c.id ? 'Saving…' : c.is_archived ? 'Restore coach' : 'Archive coach'}</button>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs text-gray-500 uppercase tracking-wider">Email</span>
                          <span className="text-sm text-gray-700 break-words">{c.email}</span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs text-gray-500 uppercase tracking-wider">Admin</span>
                          <button
                            onClick={() => toggleAdminStatus(c.id, c.is_admin || false)}
                            disabled={updatingAdminCoachId !== null}
                            aria-label={`${c.is_admin ? 'Remove admin privileges from' : 'Make'} ${c.full_name} ${c.is_admin ? '' : 'an admin'}`}
                            title={c.is_admin ? 'Click to remove admin privileges' : 'Click to make this coach an admin'}
                            className={`mt-1 px-3 py-2 rounded text-sm font-medium min-h-[44px] w-fit disabled:cursor-wait disabled:opacity-60 ${
                              c.is_admin
                                ? 'bg-green-100 text-green-800'
                                : 'bg-gray-100 text-gray-800'
                            }`}
                          >
                            {updatingAdminCoachId === c.id ? 'Saving…' : c.is_admin ? 'Yes' : 'No'}
                          </button>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs text-gray-500 uppercase tracking-wider">Joined</span>
                          <span className="text-sm text-gray-700">{new Date(c.created_at).toLocaleDateString()}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Evaluations Tab */}
        {activeTab === 'evaluations' && (
          <div>
            {loading ? (
              <div className="text-center py-8">Loading...</div>
            ) : evaluations.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-lg shadow">
                <p className="text-gray-500">No evaluations yet.</p>
              </div>
            ) : (
              <div className="bg-white rounded-lg shadow overflow-hidden">
                {/* Desktop Table */}
                <table className="hidden md:table min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Athlete</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Coach</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Skills Evaluated</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {evaluations.map((ev) => (
                      <tr key={ev.id}>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                          {ev.athlete_name}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {ev.coach_name}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {ev.skill_scores?.length || 0} skills
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {new Date(ev.created_at).toLocaleDateString()}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-500 max-w-xs truncate">
                          {ev.notes || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Mobile Card Layout */}
                <div className="md:hidden divide-y divide-gray-200">
                  {evaluations.map((ev) => (
                    <div key={ev.id} className="p-4 bg-white">
                      <div className="mb-3">
                        <p className="text-sm font-medium text-gray-900 break-words">{ev.athlete_name}</p>
                      </div>
                      <div className="space-y-2">
                        <div className="flex flex-col">
                          <span className="text-xs text-gray-500 uppercase tracking-wider">Coach</span>
                          <span className="text-sm text-gray-700 break-words">{ev.coach_name}</span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs text-gray-500 uppercase tracking-wider">Skills Evaluated</span>
                          <span className="text-sm text-gray-700">{ev.skill_scores?.length || 0} skills</span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs text-gray-500 uppercase tracking-wider">Date</span>
                          <span className="text-sm text-gray-700">{new Date(ev.created_at).toLocaleDateString()}</span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs text-gray-500 uppercase tracking-wider">Notes</span>
                          <span className="text-sm text-gray-700 break-words">{ev.notes || '-'}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Report Cards Tab */}
        {activeTab === 'report-cards' && (
          <div>
            {loading ? (
              <div className="text-center py-8">Loading...</div>
            ) : reportCards.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-lg shadow">
                <p className="text-gray-500">No report cards submitted yet.</p>
              </div>
            ) : (
              <div className="bg-white rounded-lg shadow overflow-hidden">
                {/* Desktop Table */}
                <table className="hidden md:table min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Athlete</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Coach</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Submitted</th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {reportCards.map((rc) => (
                      <tr key={rc.id}>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                          {rc.athlete_name}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {rc.coach_name}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm">
                          <span className={`px-2 py-1 rounded text-xs font-medium ${
                            rc.status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                            rc.status === 'approved' ? 'bg-green-100 text-green-800' :
                            rc.status === 'rejected' ? 'bg-red-100 text-red-800' :
                            'bg-blue-100 text-blue-800'
                          }`}>
                            {rc.status}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {new Date(rc.created_at).toLocaleDateString()}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                          <button
                            onClick={() => loadReportCardPreview(rc)}
                            className="text-gray-600 hover:text-gray-900 mr-3"
                          >
                            Preview
                          </button>
                          {rc.status === 'pending' && (
                            <button
                              onClick={() => openReviewModal(rc)}
                              className="text-blue-600 hover:text-blue-900 mr-3"
                            >
                              Review
                            </button>
                          )}
                          {rc.status === 'approved' && (
                            <button
                              onClick={() => openReviewModal(rc)}
                              className="text-orange-600 hover:text-orange-900 mr-3"
                            >
                              Amend
                            </button>
                          )}
                          {rc.status === 'rejected' && (
                            <button
                              onClick={() => unrejectReportCard(rc.id)}
                              className="text-blue-600 hover:text-blue-900 mr-3"
                            >
                              Return to Review
                            </button>
                          )}
                          {rc.status === 'approved' && !rc.sent_to_parents && (
                            <button
                              onClick={() => sendReportCard(rc.id)}
                              className="text-green-600 hover:text-green-900 mr-3"
                            >
                              Send to Parents
                            </button>
                          )}
                          {rc.sent_to_parents && (
                            <span className="text-gray-400 text-xs mr-3">Sent {new Date(rc.sent_at!).toLocaleDateString()}</span>
                          )}
                          <button
                            onClick={() => deleteReportCard(rc.id)}
                            className="text-red-500 hover:text-red-700"
                            title="Delete report card"
                          >
                            <svg className="w-4 h-4 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Mobile Card Layout */}
                <div className="md:hidden divide-y divide-gray-200">
                  {reportCards.map((rc) => (
                    <div key={rc.id} className="p-4 bg-white">
                      <div className="mb-3">
                        <p className="text-sm font-medium text-gray-900 break-words">{rc.athlete_name}</p>
                      </div>
                      <div className="space-y-2 mb-4">
                        <div className="flex flex-col">
                          <span className="text-xs text-gray-500 uppercase tracking-wider">Coach</span>
                          <span className="text-sm text-gray-700 break-words">{rc.coach_name}</span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs text-gray-500 uppercase tracking-wider">Status</span>
                          <span className={`inline-block mt-1 px-2 py-1 rounded text-xs font-medium w-fit ${
                            rc.status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                            rc.status === 'approved' ? 'bg-green-100 text-green-800' :
                            rc.status === 'rejected' ? 'bg-red-100 text-red-800' :
                            'bg-blue-100 text-blue-800'
                          }`}>
                            {rc.status}
                          </span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs text-gray-500 uppercase tracking-wider">Submitted</span>
                          <span className="text-sm text-gray-700">{new Date(rc.created_at).toLocaleDateString()}</span>
                        </div>
                        {rc.sent_to_parents && (
                          <div className="flex flex-col">
                            <span className="text-xs text-gray-500 uppercase tracking-wider">Sent</span>
                            <span className="text-sm text-gray-400">{new Date(rc.sent_at!).toLocaleDateString()}</span>
                          </div>
                        )}
                      </div>
                      <div className="space-y-2">
                        <button
                          onClick={() => loadReportCardPreview(rc)}
                          className="w-full py-2.5 px-4 bg-gray-100 text-gray-700 text-sm font-medium rounded hover:bg-gray-200 min-h-[44px]"
                        >
                          Preview
                        </button>
                        {rc.status === 'pending' && (
                          <button
                            onClick={() => openReviewModal(rc)}
                            className="w-full py-2.5 px-4 bg-blue-50 text-blue-600 text-sm font-medium rounded hover:bg-blue-100 min-h-[44px]"
                          >
                            Review
                          </button>
                        )}
                        {rc.status === 'approved' && (
                          <button
                            onClick={() => openReviewModal(rc)}
                            className="w-full py-2.5 px-4 bg-orange-50 text-orange-600 text-sm font-medium rounded hover:bg-orange-100 min-h-[44px]"
                          >
                            Amend
                          </button>
                        )}
                        {rc.status === 'rejected' && (
                          <button
                            onClick={() => unrejectReportCard(rc.id)}
                            className="w-full py-2.5 px-4 bg-blue-50 text-blue-600 text-sm font-medium rounded hover:bg-blue-100 min-h-[44px]"
                          >
                            Return to Review
                          </button>
                        )}
                        {rc.status === 'approved' && !rc.sent_to_parents && (
                          <button
                            onClick={() => sendReportCard(rc.id)}
                            className="w-full py-2.5 px-4 bg-green-50 text-green-600 text-sm font-medium rounded hover:bg-green-100 min-h-[44px]"
                          >
                            Send to Parents
                          </button>
                        )}
                        <button
                          onClick={() => deleteReportCard(rc.id)}
                          className="w-full py-2.5 px-4 bg-red-50 text-red-600 text-sm font-medium rounded hover:bg-red-100 min-h-[44px] flex items-center justify-center gap-2"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Report Card Review Modal */}
        {selectedReportCard && selectedEvaluation && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-start justify-center z-50 overflow-y-auto py-8">
            <div className="bg-white rounded-lg p-6 max-w-3xl w-full mx-4">
              <h3 className="text-xl font-bold text-gray-900 mb-4">Review Report Card</h3>
              
              {/* Athlete & Coach Info - Editable */}
              <div className="bg-gray-50 p-4 rounded-lg mb-6 space-y-3">
                <div className="flex items-center gap-2">
                  <strong className="text-gray-700 w-20">Athlete:</strong>
                  <input
                    type="text"
                    value={editableAthleteName}
                    onChange={(e) => setEditableAthleteName(e.target.value)}
                    className="flex-1 px-2 py-1 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <strong className="text-gray-700 w-20">Coach:</strong>
                  <input
                    type="text"
                    value={editableCoachName}
                    onChange={(e) => setEditableCoachName(e.target.value)}
                    className="flex-1 px-2 py-1 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <strong className="text-gray-700 w-20">Group:</strong>
                  <input
                    type="text"
                    value={editableGroupName}
                    onChange={(e) => setEditableGroupName(e.target.value)}
                    className="flex-1 px-2 py-1 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                <p className="text-gray-500 text-sm">
                  <strong>Submitted:</strong> {new Date(selectedReportCard.created_at).toLocaleString()}
                </p>
              </div>

              {/* Athlete Evaluation Notes */}
              <div className="mb-6">
                <h4 className="font-bold text-lg mb-3 border-b pb-2">Athlete Evaluation</h4>
                <textarea
                  value={editableNotes}
                  onChange={(e) => setEditableNotes(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-1 focus:ring-blue-500"
                  placeholder="How did the athlete do this season?"
                />
              </div>

              {/* Editable Skill Scores */}
              <div className="mb-6">
                <h4 className="font-bold text-lg mb-3 border-b pb-2">Skill Evaluations (Editable)</h4>
                {editableScores.length > 0 ? (
                  <div className="space-y-3">
                    {editableScores.map((score: any, index: number) => {
                      // Check if this is a training skill or program skill
                      const isTrainingSkill = score.skill_id?.startsWith('training-')
                      const isProgramSkill = score.skill_id?.startsWith('program-')
                      
                      // Helper to check if current score is "Yes"/"Recommended"
                      const isYesValue = (val: number | string | null): boolean => {
                        if (val === null) return false
                        if (val === "Yes" || val === "Recommended") return true
                        if (typeof val === 'number' && (val === 3 || val === 4)) return true
                        return false
                      }
                      
                      // Show a category heading when the category changes (list is in template order)
                      const showCategoryHeader = !!score.category && score.category !== editableScores[index - 1]?.category
                      
                      return (
                        <div key={score.skill_id || index}>
                          {showCategoryHeader && (
                            <h5 className="text-xs font-semibold text-gray-500 uppercase tracking-wider pt-3 pb-1">
                              {score.category}
                            </h5>
                          )}
                        <div className="flex items-center justify-between py-2 border-b border-gray-100">
                          <span className="font-medium flex-1">{score.skill_name}</span>
                          {isTrainingSkill ? (
                            // Single "Recommended" toggle for Training skills - click to select, click again to deselect
                            <button
                              onClick={() => {
                                const newScores = [...editableScores]
                                // Toggle between "Recommended" and null
                                newScores[index].score = isYesValue(score.score) ? null : "Recommended"
                                setEditableScores(newScores)
                              }}
                              className={`px-4 py-2 flex items-center justify-center border rounded font-medium transition-colors ${
                                isYesValue(score.score)
                                  ? 'bg-blue-500 text-white border-blue-500' 
                                  : 'bg-white text-gray-600 hover:bg-gray-50'
                              }`}
                            >
                              {isYesValue(score.score) ? "Recommended" : "Select"}
                            </button>
                          ) : isProgramSkill ? (
                            // Yes/No toggle for Program skills
                            <div className="flex gap-2">
                              <button
                                onClick={() => {
                                  const newScores = [...editableScores]
                                  newScores[index].score = "Yes"
                                  setEditableScores(newScores)
                                }}
                                className={`px-4 py-2 flex items-center justify-center border rounded font-medium transition-colors ${
                                  isYesValue(score.score)
                                    ? 'bg-green-500 text-white border-green-500' 
                                    : 'bg-white text-gray-600 hover:bg-gray-50'
                                }`}
                              >
                                Yes
                              </button>
                              <button
                                onClick={() => {
                                  const newScores = [...editableScores]
                                  newScores[index].score = "No"
                                  setEditableScores(newScores)
                                }}
                                className={`px-4 py-2 flex items-center justify-center border rounded font-medium transition-colors ${
                                  score.score === "No"
                                    ? 'bg-gray-500 text-white border-gray-500' 
                                    : 'bg-white text-gray-600 hover:bg-gray-50'
                                }`}
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            // Numeric buttons for regular skills
                            <div className="flex gap-2">
                              {[1, 2, 3, 4].map((num) => (
                                <button
                                  key={num}
                                  onClick={() => {
                                    const newScores = [...editableScores]
                                    newScores[index].score = num
                                    setEditableScores(newScores)
                                  }}
                                  className={`w-10 h-10 flex items-center justify-center border rounded font-medium transition-colors ${
                                    score.score === num 
                                      ? 'bg-blue-500 text-white border-blue-500' 
                                      : 'bg-white text-gray-600 hover:bg-gray-50'
                                  }`}
                                >
                                  {num}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className="text-gray-500">No skills evaluated</p>
                )}
              </div>

              {/* Category Notes (per-section coach comments) */}
              {selectedEvaluation.category_notes && Object.keys(selectedEvaluation.category_notes).length > 0 && (
                <div className="mb-6">
                  <h4 className="font-bold text-lg mb-3 border-b pb-2">Category Notes</h4>
                  <div className="space-y-2">
                    {Object.entries(selectedEvaluation.category_notes).filter(([, note]: [string, any]) => note && String(note).trim()).map(([category, note]: [string, any]) => (
                      <div key={category} className="bg-gray-50 rounded p-3">
                        <span className="text-xs font-medium text-gray-500 uppercase">{category}</span>
                        <p className="text-sm text-gray-700 mt-1">{String(note)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Editable Notes */}
              <div className="mb-6">
                <label className="block font-bold text-lg mb-3 border-b pb-2">Coach Notes (Editable)</label>
                <textarea
                  value={editableNotes}
                  onChange={(e) => setEditableNotes(e.target.value)}
                  placeholder="Edit coach notes..."
                  className="w-full border border-gray-300 rounded p-3 text-sm"
                  rows={4}
                />
              </div>
              
              {/* Admin Notes */}
              <div className="mb-6">
                <label className="block font-bold text-lg mb-3 border-b pb-2">Admin Notes (Internal)</label>
                <textarea
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  placeholder="Add notes for the coach (optional)..."
                  className="w-full border border-gray-300 rounded p-3 text-sm"
                  rows={3}
                />
              </div>

              <div className="flex justify-end gap-3">
                <button
                  onClick={() => {
                    setSelectedReportCard(null)
                    setSelectedEvaluation(null)
                    setEditableScores([])
                    setEditableNotes('')
                    setAdminNotes('')
                  }}
                  className="py-2 px-4 border border-gray-300 rounded text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={() => rejectReportCard(selectedReportCard.id)}
                  className="py-2 px-4 bg-red-600 text-white rounded hover:bg-red-700"
                >
                  Reject
                </button>
                <button
                  onClick={updateEvaluationAndApprove}
                  className="py-2 px-4 bg-green-600 text-white rounded hover:bg-green-700"
                >
                  Save Changes & Approve
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Report Card Preview Modal */}
        {previewReportCard && previewEvaluation && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 overflow-y-auto">
            <div className="bg-white rounded-lg p-6 max-w-4xl w-full mx-4 my-8">
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-bold text-gray-900">Report Card Preview</h3>
                <button
                  onClick={() => {
                    setPreviewReportCard(null)
                    setPreviewEvaluation(null)
                    setPdfPreviewUrl(null)
                  }}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>

              {/* PDF Preview */}
              {pdfPreviewUrl && (
                <div className="mb-6">
                  <div className="flex justify-between items-center mb-2">
                    <h3 className="text-lg font-semibold">PDF Preview</h3>
                    <a 
                      href={pdfPreviewUrl} 
                      download="report.pdf"
                      className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
                    >
                      Download PDF
                    </a>
                  </div>
                  <iframe
                    src={pdfPreviewUrl}
                    className="w-full h-[600px] border border-gray-300 rounded"
                    title="Report Card PDF Preview"
                  />
                </div>
              )}

              {/* Actions */}
              <div className="flex justify-end gap-3">
                <button
                  onClick={() => {
                    setPreviewReportCard(null)
                    setPreviewEvaluation(null)
                    setPdfPreviewUrl(null)
                  }}
                  className="py-2 px-4 border border-gray-300 rounded text-gray-700 hover:bg-gray-50"
                >
                  Close
                </button>
                {previewReportCard.status === 'approved' && !previewReportCard.sent_to_parents && (
                  <button
                    onClick={() => {
                      sendReportCard(previewReportCard.id)
                      setPreviewReportCard(null)
                      setPreviewEvaluation(null)
                      setPdfPreviewUrl(null)
                    }}
                    className="py-2 px-4 bg-green-600 text-white rounded hover:bg-green-700"
                  >
                    Send to Parents
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Archive Confirmation Modal */}
        {showDeleteConfirm && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
              <h3 className="text-lg font-medium text-gray-900 mb-2">Confirm Archive</h3>
              <p className="text-gray-600 mb-4">
                Archive {selectedAthletes.size} athlete{selectedAthletes.size !== 1 ? 's' : ''}? Evaluation history will be preserved.
              </p>
              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setShowDeleteConfirm(false)}
                  className="py-2 px-4 border border-gray-300 rounded text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={archiveSelectedAthletes}
                  className="py-2 px-4 bg-red-600 text-white rounded hover:bg-red-700"
                >
                  Archive
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
