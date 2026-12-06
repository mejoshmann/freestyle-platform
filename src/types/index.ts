export interface Coach {
  id: string
  email: string
  full_name: string
  is_admin?: boolean
  is_archived?: boolean
  created_at: string
}

export interface Athlete {
  id: string
  full_name: string
  email?: string
  date_of_birth?: string
  group_name?: string
  day?: string
  mountain?: string
  coach_name?: string
  is_archived?: boolean
  is_demo?: boolean
  archived_at?: string | null
  metadata?: {
    first_name?: string
    last_name?: string
    sex?: string
    age?: string
    category?: string
    phone?: string
    phone2?: string
    allergies?: string
    medical_conditions?: string
    parent_email?: string
    parent_name?: string
    group?: string
    attendance?: Record<string, 'present' | 'absent' | 'future'>
  }
  created_at: string
}

export interface Skill {
  id: string
  name: string
  description?: string
}

export interface TemplateCategory {
  id: string
  name: string
  skills: Skill[]
}

export interface EvaluationTemplate {
  id: string
  coach_id: string
  name: string
  description?: string
  skills: Skill[]
  categories?: TemplateCategory[]
  created_at: string
}

export interface Evaluation {
  id: string
  athlete_id: string
  coach_id: string
  template_id?: string
  skill_scores: SkillScore[]
  notes?: string
  category_notes?: Record<string, string>
  group_name?: string
  program_type?: string
  evaluated_at: string
}

export interface SkillScore {
  skill_id: string
  skill_name: string
  score: number | string | null  // null = not evaluated/skipped, string for toggle skills ("Yes"/"No"/"Recommended"/"Not Recommended")
  notes?: string
}

export interface AthleteVideo {
  id: string
  athlete_id: string
  coach_id?: string
  storage_path: string
  public_url: string
  description?: string
  tags: string[]
  created_at: string
}

export interface AthletePhoto {
  id: string
  athlete_id: string
  coach_id?: string
  storage_path: string
  public_url: string
  description?: string
  tags: string[]
  created_at: string
}
