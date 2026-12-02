import { useNavigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import DashboardCard from '../components/dashboard/DashboardCard'
import SnowReport from '../components/dashboard/SnowReport'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

interface RecentEvaluation {
  id: string
  athlete_name: string
  created_at: string
  notes?: string
}

function getTimeGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function formatDate(): string {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

export default function Dashboard() {
  const navigate = useNavigate()
  const { coach } = useAuth()
  const [stats, setStats] = useState({
    myAthletes: 0,
    evaluationsToday: 0,
    templates: 0,
    totalEvaluations: 0
  })
  const [recentActivity, setRecentActivity] = useState<RecentEvaluation[]>([])
  const [loading, setLoading] = useState(true)
  const [athletesEvaluated, setAthletesEvaluated] = useState(0)

  useEffect(() => {
    if (coach) {
      loadDashboardData()
    }
  }, [coach])

  async function loadDashboardData() {
    if (!coach) return
    setLoading(true)

    // Get my roster count
    const { count: myAthletesCount } = await supabase
      .from('coach_roster')
      .select('*', { count: 'exact', head: true })
      .eq('coach_id', coach.id)

    // Get evaluations today
    const today = new Date().toISOString().split('T')[0]
    const { count: todayEvaluations } = await supabase
      .from('evaluations')
      .select('*', { count: 'exact', head: true })
      .eq('coach_id', coach.id)
      .gte('created_at', today)

    // Get templates count
    const { count: templatesCount } = await supabase
      .from('evaluation_templates')
      .select('*', { count: 'exact', head: true })
      .eq('coach_id', coach.id)

    // Get total evaluations this season
    const { count: totalEvaluations } = await supabase
      .from('evaluations')
      .select('*', { count: 'exact', head: true })
      .eq('coach_id', coach.id)

    setStats({
      myAthletes: myAthletesCount || 0,
      evaluationsToday: todayEvaluations || 0,
      templates: templatesCount || 0,
      totalEvaluations: totalEvaluations || 0
    })

    // Get count of distinct athletes evaluated (for progress indicator)
    if (myAthletesCount && myAthletesCount > 0) {
      const { data: evaluatedAthletes } = await supabase
        .from('evaluations')
        .select('athlete_id')
        .eq('coach_id', coach.id)

      if (evaluatedAthletes) {
        const uniqueAthletes = new Set(evaluatedAthletes.map(e => e.athlete_id))
        setAthletesEvaluated(uniqueAthletes.size)
      }
    }

    // Get recent evaluations with athlete names
    const { data: recentEvals } = await supabase
      .from('evaluations')
      .select('id, created_at, notes, athlete_id')
      .eq('coach_id', coach.id)
      .order('created_at', { ascending: false })
      .limit(5)

    if (recentEvals && recentEvals.length > 0) {
      // Get athlete names for the evaluations
      const athleteIds = recentEvals.map(e => e.athlete_id)
      const { data: athletes } = await supabase
        .from('athletes')
        .select('id, full_name')
        .in('id', athleteIds)

      const athleteMap = new Map(athletes?.map(a => [a.id, a.full_name]))

      const activity: RecentEvaluation[] = recentEvals.map(e => ({
        id: e.id,
        athlete_name: athleteMap.get(e.athlete_id) || 'Unknown Athlete',
        created_at: e.created_at,
        notes: e.notes
      }))

      setRecentActivity(activity)
    }

    setLoading(false)
  }

  function formatTimeAgo(dateString: string): string {
    const date = new Date(dateString)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMs / 3600000)
    const diffDays = Math.floor(diffMs / 86400000)

    if (diffMins < 1) return 'Just now'
    if (diffMins < 60) return `${diffMins}m ago`
    if (diffHours < 24) return `${diffHours}h ago`
    if (diffDays < 7) return `${diffDays}d ago`
    return date.toLocaleDateString()
  }

  const greeting = getTimeGreeting()
  const evalProgress = stats.myAthletes > 0
    ? Math.round((athletesEvaluated / stats.myAthletes) * 100)
    : 0

  return (
    <div className="mx-auto max-w-[1500px] space-y-7 p-5 sm:p-7 lg:p-10">
      <div className="flex flex-col gap-7">
        <div className="order-1 flex flex-wrap items-end justify-between gap-4 pt-1">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-freestyle-red">Coach workspace</p>
            <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              {greeting}{coach?.full_name ? `, ` : ''}{coach?.full_name ? <span className="text-freestyle-red">{coach.full_name}</span> : ''}
            </h1>
            <p className="mt-2 text-sm font-medium text-slate-500">{formatDate()}</p>
          </div>
          <button onClick={() => navigate('/roster')} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-freestyle-red px-5 text-sm font-semibold text-white shadow-lg shadow-red-900/15 transition hover:-translate-y-0.5 hover:bg-red-600">
            Start an evaluation <span aria-hidden="true">→</span>
          </button>
        </div>
        <div className="order-2"><SnowReport /></div>
      </div>

      {/* Stats Overview */}
      <div>
        <h2 className="mb-4 text-lg font-bold tracking-tight text-slate-950">Your season at a glance</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <div onClick={() => navigate('/roster')} className="cursor-pointer rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg sm:p-6">
            <p className="text-sm font-medium text-slate-500">My Athletes</p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
              {loading ? '--' : stats.myAthletes}
            </p>
          </div>
          <div onClick={() => navigate('/roster')} className="cursor-pointer rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg sm:p-6">
            <p className="text-sm font-medium text-slate-500">Evaluations Today</p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-emerald-600">
              {loading ? '--' : stats.evaluationsToday}
            </p>
          </div>
          <div onClick={() => navigate('/roster')} className="col-span-2 cursor-pointer rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg sm:col-span-1 sm:p-6">
            <p className="text-sm font-medium text-slate-500">Total Evaluations</p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
              {loading ? '--' : stats.totalEvaluations}
            </p>
          </div>
        </div>

        {/* Season Progress */}
        {stats.myAthletes > 0 && !loading && (
          <div className="mt-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-gray-700">Athletes Evaluated</p>
              <p className="text-sm font-medium text-gray-500">
                {athletesEvaluated}/{stats.myAthletes}
              </p>
            </div>
            <div className="h-2 rounded-full bg-slate-100">
              <div
                className="bg-gradient-to-r from-red-500 to-red-600 rounded-full h-2 transition-all duration-500"
                style={{ width: `${evalProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div>
        <h2 className="mb-3 text-lg font-bold tracking-tight text-slate-950">Quick actions</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-6">
          <DashboardCard
            title="My Roster"
            description="View athletes and start evaluations"
            onClick={() => navigate('/roster')}
          />
          <DashboardCard
            title="View Evaluations"
            description="Review past athlete evaluations"
            onClick={() => navigate('/roster')}
          />
        </div>
      </div>

      {/* Recent Activity */}
      <div>
        <h2 className="mb-4 text-lg font-bold tracking-tight text-slate-950">Recent activity</h2>
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          {loading ? (
            <div className="p-6 text-center">
              <p className="text-gray-500">Loading...</p>
            </div>
          ) : recentActivity.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-gray-500 py-8">No recent activity</p>
              <p className="text-sm text-gray-400">Start by adding athletes to your roster and creating evaluations</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {recentActivity.map((activity) => (
                <div key={activity.id} className="p-4 hover:bg-gray-50">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-medium text-gray-900">
                        Evaluated {activity.athlete_name}
                      </p>
                      {activity.notes && (
                        <p className="text-sm text-gray-500 mt-1 line-clamp-1">
                          {activity.notes}
                        </p>
                      )}
                    </div>
                    <span className="text-sm text-gray-500">
                      {formatTimeAgo(activity.created_at)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
