import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import MediaGallery from '../components/media/MediaGallery'
import SkillEvaluator from '../components/evaluation/SkillEvaluator'
import { fundamentalzTemplates, freestylerzTemplates } from '../data/defaultTemplates'
import type { Athlete, Skill, SkillScore, TemplateCategory } from '../types'

interface Evaluation {
  id: string
  athlete_id: string
  coach_id: string
  skill_scores: SkillScore[]
  notes: string
  group_name?: string
  program_type?: string
  category_notes?: Record<string, string>
  created_at: string
  season_id?: string
}

export default function Evaluations() {
  const { athleteId } = useParams<{ athleteId: string }>()
  const { coach } = useAuth()
  const navigate = useNavigate()
  const [athlete, setAthlete] = useState<Athlete | null>(null)
  const [evaluations, setEvaluations] = useState<Evaluation[]>([])
  const [loading, setLoading] = useState(true)
  const [editingEvaluation, setEditingEvaluation] = useState<Evaluation | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [seasonNames, setSeasonNames] = useState<Record<string, string>>({})
  const [activeSeasonId, setActiveSeasonId] = useState('')
  const [isOnActiveRoster, setIsOnActiveRoster] = useState(false)

  async function loadData() {
    if (!coach || !athleteId) {
      setLoading(false)
      return
    }

    // Load athlete details
    const { data: athleteData } = await supabase
      .from('athletes')
      .select('*')
      .eq('id', athleteId)
      .single()

    if (athleteData) setAthlete(athleteData)

    // Load evaluations
    const { data: evaluationsData } = await supabase
      .from('evaluations')
      .select('*')
      .eq('athlete_id', athleteId)
      .eq('coach_id', coach.id)
      .order('created_at', { ascending: false })

    if (evaluationsData) setEvaluations(evaluationsData)
    const { data: seasons } = await supabase.from('seasons').select('id, name, is_active, is_archived')
    const names: Record<string, string> = {}
    seasons?.forEach((season) => { names[season.id] = season.name })
    setSeasonNames(names)
    const activeSeason = seasons?.find((season) => season.is_active && !season.is_archived)
    setActiveSeasonId(activeSeason?.id || '')
    if (activeSeason) {
      const { data: rosterEntry } = await supabase.from('coach_roster').select('id').eq('coach_id', coach.id).eq('athlete_id', athleteId).eq('season_id', activeSeason.id).maybeSingle()
      setIsOnActiveRoster(!!rosterEntry)
    } else setIsOnActiveRoster(false)
    setLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [athleteId, coach])

  async function handleUpdateEvaluation(
    scores: SkillScore[],
    notes: string,
    groupName: string,
    categoryNotes?: Record<string, string>
  ) {
    if (!editingEvaluation || isSubmitting) return
    setIsSubmitting(true)

    try {
      const { error } = await supabase
        .from('evaluations')
        .update({
          skill_scores: scores,
          notes,
          group_name: groupName || null,
          category_notes: categoryNotes || null,
          updated_at: new Date().toISOString()
        })
        .eq('id', editingEvaluation.id)

      if (error) {
        alert('Error updating evaluation: ' + error.message)
        return
      }

      // Reset linked report card status to pending for admin re-review
      const { error: rcError } = await supabase
        .from('report_cards')
        .update({ status: 'pending' })
        .eq('evaluation_id', editingEvaluation.id)

      if (rcError) {
        console.error('Error resetting report card status:', rcError)
      }

      setEditingEvaluation(null)
      await loadData()
    } finally {
      setIsSubmitting(false)
    }
  }

  function getSkillsForProgram(programType?: string): Skill[] {
    const templates = programType === 'fundamentalz'
      ? fundamentalzTemplates
      : freestylerzTemplates
    return templates.flatMap(t => t.skills)
  }

  function getCategoriesForProgram(programType?: string): TemplateCategory[] | undefined {
    const templates = programType === 'fundamentalz'
      ? fundamentalzTemplates
      : freestylerzTemplates
    return templates.map(t => ({ id: t.name.toLowerCase().replace(/\s+/g, '-'), name: t.name, skills: t.skills }))
  }

  function startEvaluation() {
    if (!athleteId) return
    navigate('/roster', { state: { startEvaluationFor: athleteId } })
  }

  if (loading) {
    return (
      <div className="p-8">
        <div className="text-center py-8 text-gray-600">Loading...</div>
      </div>
    )
  }

  if (!athlete) {
    return (
      <div className="p-8">
        <div className="text-center py-8 text-gray-500">Athlete not found</div>
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-center gap-3 mb-6">
          <div>
            <div className="flex flex-wrap items-center gap-2"><h2 className="text-2xl font-bold tracking-tight text-gray-900">{athlete.full_name}</h2>{athlete.is_demo && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">Practice athlete</span>}</div>
            <p className="text-gray-500 text-sm">
              {evaluations.length} evaluation{evaluations.length !== 1 ? 's' : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={startEvaluation}
              disabled={!activeSeasonId || !isOnActiveRoster}
              title={!isOnActiveRoster ? 'Add this athlete to your active season roster first.' : undefined}
              className="min-h-11 rounded-xl bg-freestyle-red px-4 py-2 font-semibold text-white shadow-sm hover:bg-red-700"
            >
              Start evaluation
            </button>
            <button
              onClick={() => navigate('/roster')}
              className="hidden sm:block py-2 px-4 border border-gray-300 text-gray-700 rounded hover:bg-gray-50"
            >
              Back to Roster
            </button>
          </div>
        </div>

        {/* Media Gallery */}
        <div className="bg-white rounded-xl shadow p-6 mb-6">
          <h3 className="text-lg font-medium text-gray-900 mb-4">Media Gallery</h3>
          <MediaGallery athleteId={athleteId!} isCoach={true} />
        </div>

        {/* Evaluations List */}
        {evaluations.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-xl shadow">
            <p className="text-gray-600 font-medium">No evaluations yet</p>
            <p className="mt-1 text-sm text-gray-500">Start an evaluation to add the first one to {athlete.full_name}’s history.</p>
            {isOnActiveRoster && <button
              onClick={startEvaluation}
              className="mt-5 min-h-12 rounded-xl bg-freestyle-red px-6 py-3 font-semibold text-white hover:bg-red-700"
            >
              Start evaluation
            </button>}
          </div>
        ) : (
          <div className="space-y-4">
            {evaluations.map((evaluation, index) => (
              <div key={evaluation.id} className="bg-white rounded-xl shadow p-6">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h3 className="text-lg font-medium text-gray-900">
                      Evaluation #{evaluations.length - index}
                    </h3>
                    {evaluation.group_name && (
                      <p className="text-sm text-blue-400 lg:text-blue-600 mt-1">
                        Group: {evaluation.group_name}
                      </p>
                    )}
                    <p className="mt-1 text-xs font-medium text-slate-500">{seasonNames[evaluation.season_id || ''] || 'Past records'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {evaluation.program_type === 'fundamentalz' && (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                        FUNdamentalz
                      </span>
                    )}
                    {evaluation.program_type === 'freestylerz' && (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                        Freestylerz - Girlstylerz / Night Riders
                      </span>
                    )}
                    {evaluation.created_at && (
                      <span className="text-sm text-gray-500">
                        {new Date(evaluation.created_at).toLocaleDateString('en-US', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </span>
                    )}
                    {evaluation.season_id === activeSeasonId && activeSeasonId && <button
                      onClick={() => setEditingEvaluation(evaluation)}
                      className="ml-2 text-blue-600 hover:text-blue-700 text-sm font-medium"
                    >
                      Edit
                    </button>}
                  </div>
                </div>

                {/* Skill Scores */}
                <div className="mb-4">
                  <h4 className="text-sm font-medium text-gray-700 mb-2">Skill Scores</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {evaluation.skill_scores?.filter((s: { skill_id: string; skill_name: string; score: number | string | null }) => {
                      // For training skills, only show if recommended (hide null/Not Recommended)
                      const isTrainingSkill = s.skill_id?.startsWith('training-')
                      if (isTrainingSkill) {
                        const isRecommended = s.score === "Recommended" || s.score === 3 || s.score === 4
                        return isRecommended
                      }
                      // For all other skills, show if score is not null
                      return s.score !== null
                    }).map((skill: { skill_id: string; skill_name: string; score: number | string | null }) => {
                      // Check if this is a training skill or program skill
                      const isTrainingSkill = skill.skill_id?.startsWith('training-')
                      const isProgramSkill = skill.skill_id?.startsWith('program-')
                      const isToggleSkill = isTrainingSkill || isProgramSkill
                      
                      // Helper to check if score is "Yes"/"Recommended" (handles both string and legacy numeric)
                      const isYesValue = (val: number | string | null): boolean => {
                        if (val === null) return false
                        if (val === "Yes" || val === "Recommended") return true
                        if (typeof val === 'number' && (val === 3 || val === 4)) return true
                        return false
                      }
                      
                      // Get display value for toggle skills (convert legacy numeric to text)
                      const getDisplayValue = (val: number | string | null): string => {
                        if (val === null) return '-'
                        // For toggle skills, convert legacy numeric values to text
                        if (isToggleSkill && typeof val === 'number') {
                          if (val === 3 || val === 4) return isTrainingSkill ? "Recommended" : "Yes"
                          if (val === 1 || val === 2) return isTrainingSkill ? "" : "No"
                        }
                        // For training skills, only show "Recommended" - hide "Not Recommended"
                        if (isTrainingSkill && val === "Not Recommended") return ""
                        return String(val)
                      }
                      
                      // Determine display color based on score value
                      let scoreColorClass = 'text-blue-600'
                      if (isYesValue(skill.score)) {
                        scoreColorClass = 'text-green-600'
                      }
                      
                      return (
                        <div key={skill.skill_id} className="flex justify-between bg-gray-50 rounded px-3 py-2">
                          <span className="text-sm text-gray-600 truncate mr-2">{skill.skill_name}</span>
                          <span className={`text-sm font-medium ${scoreColorClass}`}>{getDisplayValue(skill.score)}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Overall Notes */}
                {evaluation.notes && (
                  <div className="mb-4">
                    <h4 className="text-sm font-medium text-gray-700 mb-1">Overall Feedback</h4>
                    <p className="text-sm text-gray-600 bg-gray-50 rounded p-3">{evaluation.notes}</p>
                  </div>
                )}

                {/* Category Notes */}
                {evaluation.category_notes && Object.keys(evaluation.category_notes).length > 0 && (
                  <div className="mb-4">
                    <h4 className="text-sm font-medium text-gray-700 mb-2">Coach Notes</h4>
                    <div className="space-y-2">
                      {Object.entries(evaluation.category_notes).filter(([, note]) => note && note.trim()).map(([category, note]) => (
                        <div key={category} className="bg-gray-50 rounded p-3">
                          <span className="text-xs font-medium text-gray-500 uppercase">{category}</span>
                          <p className="text-sm text-gray-600 mt-1">{note}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Evaluation Modal */}
      {editingEvaluation && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-end sm:items-center justify-center p-0 sm:p-4 z-50">
          <div className="w-full sm:max-w-2xl bg-white rounded-t-lg sm:rounded-lg shadow-lg max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
            <SkillEvaluator
              athleteId={athleteId!}
              athleteName={athlete?.full_name || ''}
              skills={getSkillsForProgram(editingEvaluation.program_type)}
              categories={getCategoriesForProgram(editingEvaluation.program_type)}
              programType={editingEvaluation.program_type}
              evaluationId={editingEvaluation.id}
              initialScores={editingEvaluation.skill_scores}
              initialNotes={editingEvaluation.notes || ''}
              initialCategoryNotes={editingEvaluation.category_notes}
              initialGroupName={editingEvaluation.group_name || ''}
              onSave={handleUpdateEvaluation}
              onCancel={() => setEditingEvaluation(null)}
              isSubmitting={isSubmitting}
            />
          </div>
        </div>
      )}
    </div>
  )
}
