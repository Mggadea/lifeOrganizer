import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../supabaseClient'
import { useAuth } from '../../contexts/AuthContext'
import type { FocusTarget, Habit, Todo } from '../../types'
import styles from './PomodoroPage.module.css'

const WORK_PRESETS = [15, 25, 50]
const BREAK_PRESETS = [5, 10]

type Phase = 'work' | 'break'

function fmt(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`
}

/** Short WebAudio chime — no asset needed. */
function beep() {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext
    const ctx = new Ctx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.frequency.value = 880
    osc.type = 'sine'
    gain.gain.setValueAtTime(0.001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6)
    osc.start()
    osc.stop(ctx.currentTime + 0.6)
  } catch {
    /* audio not available — ignore */
  }
}

export default function PomodoroPage({
  active,
  focusTarget,
  onClearFocus,
}: {
  active: boolean
  focusTarget: FocusTarget | null
  onClearFocus: () => void
}) {
  const { user } = useAuth()

  const [workMin, setWorkMin] = useState(25)
  const [breakMin, setBreakMin] = useState(5)
  const [phase, setPhase] = useState<Phase>('work')
  const [secondsLeft, setSecondsLeft] = useState(25 * 60)
  const [running, setRunning] = useState(false)
  const [selected, setSelected] = useState<FocusTarget | null>(null)

  const [todos, setTodos] = useState<Todo[]>([])
  const [habits, setHabits] = useState<Habit[]>([])
  const [completedToday, setCompletedToday] = useState(0)
  const [minutesToday, setMinutesToday] = useState(0)

  const endTimeRef = useRef<number>(0)
  const phaseTotal = (phase === 'work' ? workMin : breakMin) * 60

  const loadPickerData = useCallback(async () => {
    const [{ data: t }, { data: h }] = await Promise.all([
      supabase
        .from('todos')
        .select('*')
        .eq('completed', false)
        .order('created_at', { ascending: false }),
      supabase.from('habits').select('*').order('created_at'),
    ])
    setTodos(t ?? [])
    setHabits(h ?? [])
  }, [])

  const loadTodayStats = useCallback(async () => {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const { data } = await supabase
      .from('pomodoro_sessions')
      .select('duration_minutes')
      .eq('completed', true)
      .gte('started_at', start.toISOString())
    setCompletedToday(data?.length ?? 0)
    setMinutesToday(
      (data ?? []).reduce((sum, s) => sum + (s.duration_minutes ?? 0), 0),
    )
  }, [])

  // Refresh picker + stats whenever this tab becomes active, so tasks/habits
  // added on other tabs show up here (silent — no loading indicator).
  useEffect(() => {
    if (active) {
      loadPickerData()
      loadTodayStats()
    }
  }, [active, loadPickerData, loadTodayStats])

  // Consume a "starred" target coming from the Todos / Habits tabs.
  useEffect(() => {
    if (focusTarget) {
      setSelected(focusTarget)
      setPhase('work')
      setRunning(false)
      setSecondsLeft(workMin * 60)
      onClearFocus()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTarget])

  const completeWorkSession = useCallback(async () => {
    if (!user) return
    await supabase.from('pomodoro_sessions').insert({
      user_id: user.id,
      todo_id: selected?.type === 'todo' ? selected.id : null,
      habit_id: selected?.type === 'habit' ? selected.id : null,
      label: selected?.label ?? 'Focus session',
      duration_minutes: workMin,
      completed: true,
      ended_at: new Date().toISOString(),
    })

    // Focusing a habit and finishing counts it done for today.
    if (selected?.type === 'habit') {
      const today = localDate(new Date())
      await supabase
        .from('habit_logs')
        .upsert(
          { user_id: user.id, habit_id: selected.id, log_date: today },
          { onConflict: 'habit_id,log_date' },
        )
    }
    await loadTodayStats()
  }, [user, selected, workMin, loadTodayStats])

  // Ticking loop, driven by an absolute end time to avoid drift.
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => {
      const remaining = Math.max(
        0,
        Math.round((endTimeRef.current - Date.now()) / 1000),
      )
      setSecondsLeft(remaining)
      if (remaining <= 0) {
        window.clearInterval(id)
        setRunning(false)
        beep()
        if (phase === 'work') {
          completeWorkSession()
          setPhase('break')
          setSecondsLeft(breakMin * 60)
        } else {
          setPhase('work')
          setSecondsLeft(workMin * 60)
        }
      }
    }, 250)
    return () => window.clearInterval(id)
  }, [running, phase, workMin, breakMin, completeWorkSession])

  const start = () => {
    endTimeRef.current = Date.now() + secondsLeft * 1000
    setRunning(true)
  }
  const pause = () => setRunning(false)
  const reset = () => {
    setRunning(false)
    setSecondsLeft(phaseTotal)
  }

  const switchPhase = (p: Phase) => {
    setRunning(false)
    setPhase(p)
    setSecondsLeft((p === 'work' ? workMin : breakMin) * 60)
  }

  const applyWork = (m: number) => {
    setWorkMin(m)
    if (phase === 'work' && !running) setSecondsLeft(m * 60)
  }
  const applyBreak = (m: number) => {
    setBreakMin(m)
    if (phase === 'break' && !running) setSecondsLeft(m * 60)
  }

  const onPickTarget = (value: string) => {
    if (!value) {
      setSelected(null)
      return
    }
    const [type, id] = value.split(':')
    if (type === 'todo') {
      const t = todos.find((x) => x.id === id)
      if (t) setSelected({ type: 'todo', id, label: t.title })
    } else {
      const h = habits.find((x) => x.id === id)
      if (h) setSelected({ type: 'habit', id, label: h.name })
    }
  }

  const selectValue = selected ? `${selected.type}:${selected.id}` : ''
  const progress = useMemo(
    () => (phaseTotal === 0 ? 0 : 1 - secondsLeft / phaseTotal),
    [secondsLeft, phaseTotal],
  )

  const R = 130
  const circ = 2 * Math.PI * R

  return (
    <div className={styles.page}>
      <h1 className={styles.h1}>Focus</h1>

      <div className={styles.tabs}>
        <button
          className={`${styles.tab} ${phase === 'work' ? styles.tabOn : ''}`}
          onClick={() => switchPhase('work')}
        >
          Work
        </button>
        <button
          className={`${styles.tab} ${phase === 'break' ? styles.tabOn : ''}`}
          onClick={() => switchPhase('break')}
        >
          Break
        </button>
      </div>

      <div className={styles.timerWrap}>
        <svg className={styles.ring} viewBox="0 0 300 300">
          <circle
            cx="150"
            cy="150"
            r={R}
            className={styles.ringTrack}
            fill="none"
            strokeWidth="14"
          />
          <circle
            cx="150"
            cy="150"
            r={R}
            className={phase === 'work' ? styles.ringWork : styles.ringBreak}
            fill="none"
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - progress)}
            transform="rotate(-90 150 150)"
          />
        </svg>
        <div className={styles.timerCenter}>
          <div className={styles.time}>{fmt(secondsLeft)}</div>
          <div className={styles.phaseLabel}>
            {phase === 'work' ? 'Focus' : 'Break'}
          </div>
        </div>
      </div>

      <div className={styles.focusOn}>
        {selected ? (
          <span>
            Working on{' '}
            <strong>{selected.label}</strong>{' '}
            <span className={styles.typeTag}>
              {selected.type === 'todo' ? 'to-do' : 'habit'}
            </span>
          </span>
        ) : (
          <span className={styles.freeLabel}>Free session — no task linked</span>
        )}
      </div>

      <div className={styles.controls}>
        {!running ? (
          <button className={styles.primary} onClick={start}>
            {secondsLeft === phaseTotal ? 'Start' : 'Resume'}
          </button>
        ) : (
          <button className={styles.primary} onClick={pause}>
            Pause
          </button>
        )}
        <button className={styles.secondary} onClick={reset}>
          Reset
        </button>
      </div>

      <div className={styles.panel}>
        <label className={styles.panelLabel}>Link a task or habit</label>
        <select
          className={styles.picker}
          value={selectValue}
          onChange={(e) => onPickTarget(e.target.value)}
        >
          <option value="">Free session (no link)</option>
          {todos.length > 0 && (
            <optgroup label="To-dos">
              {todos.map((t) => (
                <option key={t.id} value={`todo:${t.id}`}>
                  {t.title}
                </option>
              ))}
            </optgroup>
          )}
          {habits.length > 0 && (
            <optgroup label="Habits">
              {habits.map((h) => (
                <option key={h.id} value={`habit:${h.id}`}>
                  {h.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>

        <div className={styles.durations}>
          <div className={styles.durationGroup}>
            <span className={styles.panelLabel}>Work</span>
            <div className={styles.presetRow}>
              {WORK_PRESETS.map((m) => (
                <button
                  key={m}
                  className={`${styles.preset} ${workMin === m ? styles.presetOn : ''}`}
                  onClick={() => applyWork(m)}
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>
          <div className={styles.durationGroup}>
            <span className={styles.panelLabel}>Break</span>
            <div className={styles.presetRow}>
              {BREAK_PRESETS.map((m) => (
                <button
                  key={m}
                  className={`${styles.preset} ${breakMin === m ? styles.presetOn : ''}`}
                  onClick={() => applyBreak(m)}
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className={styles.stats}>
        <div className={styles.stat}>
          <span className={styles.statNum}>{completedToday}</span>
          <span className={styles.statLabel}>sessions today</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statNum}>{minutesToday}</span>
          <span className={styles.statLabel}>focus minutes</span>
        </div>
      </div>
    </div>
  )
}
