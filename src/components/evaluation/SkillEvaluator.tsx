import { useState, useCallback } from 'react'
import type { Skill, SkillScore, TemplateCategory } from '../../types'
import { uploadAthleteMedia } from '../../lib/media'
import { autoCorrectText } from '../../lib/autoCorrect'
import { useAuth } from '../../context/AuthContext'
import EvalHeader from './EvalHeader'
import SkillsList from './SkillsList'
import DesktopActions from './DesktopActions'
import MobileEvalNav from './MobileEvalNav'
import MediaGallery from '../media/MediaGallery'

// Categories that should use Yes/No or Recommended instead of 1-4 slider
const yesNoCategories = ['Programs for Next Season']
const recommendedCategories = ['Suggested Training']

function isToggleSkill(skill: Skill): boolean {
  const skillNameLower = skill.name.toLowerCase()
  const skillIdLower = skill.id.toLowerCase()
  
  const isYesNoSkill = yesNoCategories.some(cat => {
    const catLower = cat.toLowerCase()
    return skillNameLower.includes(catLower) || 
           skillIdLower.startsWith('program-')
  })
  
  const isRecommendedSkill = recommendedCategories.some(cat => {
    const catLower = cat.toLowerCase()
    return skillNameLower.includes(catLower) || 
           skillIdLower.startsWith('training-')
  })
  
  return isYesNoSkill || isRecommendedSkill
}

interface SkillEvaluatorProps {
  athleteId: string
  athleteName: string
  skills: Skill[]
  categories?: TemplateCategory[]
  programType?: string
  onSave: (scores: SkillScore[], notes: string, groupName: string, categoryNotes?: Record<string, string>) => void
  onCancel: () => void
  onBackToRoster?: () => void
  isSubmitting?: boolean
  initialScores?: SkillScore[]
  initialNotes?: string
  initialCategoryNotes?: Record<string, string>
  initialGroupName?: string
  evaluationId?: string
}

export default function SkillEvaluator({ 
  athleteId,
  athleteName, 
  skills, 
  categories, 
  programType,
  onSave, 
  onCancel, 
  onBackToRoster,
  isSubmitting,
  initialScores,
  initialNotes,
  initialCategoryNotes,
  initialGroupName,
  evaluationId
}: SkillEvaluatorProps) {
  const { coach } = useAuth()
  // State
  const [scores, setScores] = useState<SkillScore[]>(
    skills.map(skill => {
      const existing = initialScores?.find(s => s.skill_id === skill.id)
      if (existing) {
        return { ...existing, skill_name: skill.name }
      }
      return {
        skill_id: skill.id,
        skill_name: skill.name,
        score: isToggleSkill(skill) ? null : 0,
        notes: ''
      }
    })
  )
  const [notes, setNotes] = useState(initialNotes || '')
  const [feedbackError, setFeedbackError] = useState('')
  const [groupName, setGroupName] = useState(initialGroupName || '')
  const [categoryNotes, setCategoryNotes] = useState<Record<string, string>>(initialCategoryNotes || {})
  const [mediaRefreshKey, setMediaRefreshKey] = useState(0)

  // Computed values
  const evaluatedCount = scores.filter(s => s.score !== null).length

  // Handlers
  const updateScore = useCallback((skillId: string, value: number | string | null) => {
    setScores(prev => prev.map(s => 
      s.skill_id === skillId ? { ...s, score: value } : s
    ))
  }, [])

  const updateNotes = useCallback((skillId: string, notes: string) => {
    setScores(prev => prev.map(s => 
      s.skill_id === skillId ? { ...s, notes } : s
    ))
  }, [])

  const handleCategoryNoteChange = useCallback((category: string, note: string) => {
    setCategoryNotes(prev => ({ ...prev, [category]: note }))
  }, [])

  const handleSave = useCallback(() => {
    if (!notes.trim()) {
      setFeedbackError('Overall feedback is required before you can save this evaluation.')
      return
    }
    setFeedbackError('')
    const evaluatedScores = scores.filter(s => s.score !== null)
    onSave(evaluatedScores, notes, groupName, categoryNotes)
  }, [scores, notes, groupName, categoryNotes, onSave])

  const handleRedo = useCallback(() => {
    if (!window.confirm('Clear this evaluation and start over? This only clears the unsaved form.')) return
    setScores(skills.map(skill => ({
      skill_id: skill.id,
      skill_name: skill.name,
      score: isToggleSkill(skill) ? null : 0,
      notes: '',
    })))
    setNotes('')
    setFeedbackError('')
    setGroupName('')
    setCategoryNotes({})
  }, [skills])



  const handleCaptureMedia = useCallback(async (file: File) => {
    if (!coach || !athleteId) {
      alert('Cannot upload media: missing coach or athlete information')
      return
    }
    
    const result = await uploadAthleteMedia(
      athleteId,
      athleteName,
      file,
      {
        coachId: coach.id,
        description: `Captured during evaluation - ${athleteName}`,
        tags: [athleteName, 'evaluation']
      }
    )
    
    if (result.error) {
      alert('Failed to upload media: ' + result.error)
    } else {
      console.log('Media uploaded successfully:', result.url)
      setMediaRefreshKey(prev => prev + 1)
    }
  }, [athleteId, athleteName, coach])

  // Upload handler - same as capture but for gallery uploads
  const handleUploadMedia = useCallback(async (file: File) => {
    if (!coach || !athleteId) {
      alert('Cannot upload media: missing coach or athlete information')
      return
    }
    
    const result = await uploadAthleteMedia(
      athleteId,
      athleteName,
      file,
      {
        coachId: coach.id,
        description: `Uploaded during evaluation - ${athleteName}`,
        tags: [athleteName, 'evaluation']
      }
    )
    
    if (result.error) {
      alert('Failed to upload media: ' + result.error)
    } else {
      console.log('Media uploaded successfully:', result.url)
      setMediaRefreshKey(prev => prev + 1)
    }
  }, [athleteId, athleteName, coach])

  const handleBackToRoster = useCallback(() => {
    if (onBackToRoster) {
      onBackToRoster()
    } else {
      onCancel()
    }
  }, [onBackToRoster, onCancel])

  return (
    <div className="bg-white rounded-t-lg sm:rounded-lg shadow-lg p-3 sm:p-6 max-w-full">
      {/* Header */}
      <EvalHeader 
        athleteName={athleteName}
        evaluatedCount={evaluatedCount}
        onClose={onCancel}
        isEdit={!!evaluationId}
      />

      {!evaluationId && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <p className="text-sm text-slate-600">Review the scores and notes before saving.</p>
          <button type="button" onClick={handleRedo} className="shrink-0 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-white hover:text-freestyle-red">
            Redo evaluation
          </button>
        </div>
      )}

      {/* Media Gallery */}
      <div className="mb-4">
        <MediaGallery
          key={mediaRefreshKey}
          athleteId={athleteId}
          isCoach={!!coach}
        />
      </div>

      {/* Group Name Input */}
      <div className="mb-4 sm:mb-6">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Group Name
        </label>
        <input
          type="text"
          value={groupName}
          onChange={(e) => setGroupName(e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="e.g. Snow Riders, Mountain Hawks"
        />
        <p className="text-xs text-gray-500 mt-1">Optional: Enter a custom name for your group</p>
      </div>

      {/* Athlete Evaluation */}
      <div className="mb-4 sm:mb-6">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Overall Feedback <span className="text-red-600">(required)</span>
        </label>
        <textarea
          value={notes}
          onChange={(e) => {
            const value = autoCorrectText(e.target.value)
            setNotes(value)
            if (value.trim()) setFeedbackError('')
          }}
          rows={3}
          maxLength={250}
          required
          aria-invalid={!!feedbackError}
          aria-describedby={feedbackError ? 'overall-feedback-error' : undefined}
          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="Write a brief note about the athlete's performance and any observations. Eg. Highlights, challenges, progress, areas for improvement"
        />
        {feedbackError && <p id="overall-feedback-error" role="alert" className="mt-1 text-sm text-red-700">{feedbackError}</p>}
      </div>

      {/* Skills by Category */}
      <SkillsList 
        skills={skills}
        categories={categories}
        scores={scores}
        onScoreChange={updateScore}
        onNotesChange={updateNotes}
        categoryNotes={categoryNotes}
        onCategoryNoteChange={handleCategoryNoteChange}
      />

      {/* Goals for Next Season - only for Freestylerz */}
      {programType !== 'fundamentalz' && (
        <div className="mb-4 sm:mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Goals for Next Season
          </label>
          <textarea
            value={categoryNotes['Goals for Next Season'] || ''}
            onChange={(e) => handleCategoryNoteChange('Goals for Next Season', autoCorrectText(e.target.value))}
            rows={3}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="What are the goals and focus areas for next season?"
          />
        </div>
      )}

      {/* Desktop Actions */}
      <DesktopActions 
        onSave={handleSave} 
        onCancel={onCancel} 
        onCaptureMedia={handleCaptureMedia}
        onUploadMedia={handleUploadMedia}
        isSubmitting={isSubmitting}
      />

      {/* Mobile Bottom Navigation */}
      <MobileEvalNav
        onBackToRoster={handleBackToRoster}
        onCaptureMedia={handleCaptureMedia}
        onUploadMedia={handleUploadMedia}
        onSave={handleSave}
        isSubmitting={isSubmitting}
      />
    </div>
  )
}
