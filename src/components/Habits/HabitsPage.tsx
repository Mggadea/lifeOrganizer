import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../../supabaseClient'
import { useAuth } from '../../contexts/AuthContext'
import type { FocusTarget, Habit, HabitLog } from '../../types'
import styles from './HabitsPage.module.css'

const HABIT_COLORS = [
  '#0ea5e9',
  '#8b5cf6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#ec4899',
]

/** Local YYYY-MM-DD (avoids UTC off-by-one at day boundaries). */
function localDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function lastNDays(n: number): string[] {
  const out: string[] = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    out.push(localDate(d))
  }
  return out
}

function currentStreak(dates: Set<string>): number {
  let streak = 0
  const cursor = new Date()
  // If today isn't logged yet, a streak can still be "alive" from yesterday.
  if (!dates.has(localDate(cursor))) {
    cursor.setDate(cursor.getDate() - 1)
  }
  while (dates.has(localDate(cursor))) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

export default function HabitsPage({
  onFocus,
}: {
  onFocus: (target: FocusTarget) => void
}) {
  const { user } = useAuth()
  const [habits, setHabits] = useState<Habit[]>([])
  const [logs, setLogs] = useState<HabitLog[]>([])
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [color, setColor] = useState(HABIT_COLORS[0])

  const today = localDate(new Date())
  const week = useMemo(() => lastNDays(7), [])

  const load = async () => {
    const [{ data: h }, { data: l }] = await Promise.all([
      supabase.from('habits').select('*').order('created_at'),
      supabase.from('habit_logs').select('*'),
    ])
    setHabits(h ?? [])
    setLogs(l ?? [])
    setLoading(false)
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const logsByHabit = useMemo(() => {
    const map: Record<string, Set<string>> = {}
    for (const log of logs) {
      ;(map[log.habit_id] ??= new Set()).add(log.log_date)
    }
    return map
  }, [logs])

  const addHabit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || !user) return
    const { data, error } = await supabase
      .from('habits')
      .insert({ user_id: user.id, name: trimmed, color })
      .select()
      .single()
    if (!error && data) {
      setHabits((prev) => [...prev, data])
      setName('')
    }
  }

  const toggleToday = async (habit: Habit) => {
    if (!user) return
    const done = logsByHabit[habit.id]?.has(today)
    if (done) {
      setLogs((prev) =>
        prev.filter((l) => !(l.habit_id === habit.id && l.log_date === today)),
      )
      await supabase
        .from('habit_logs')
        .delete()
        .eq('habit_id', habit.id)
        .eq('log_date', today)
    } else {
      const { data } = await supabase
        .from('habit_logs')
        .insert({ user_id: user.id, habit_id: habit.id, log_date: today })
        .select()
        .single()
      if (data) setLogs((prev) => [...prev, data])
    }
  }

  const deleteHabit = async (id: string) => {
    setHabits((prev) => prev.filter((h) => h.id !== id))
    await supabase.from('habits').delete().eq('id', id)
  }

  if (loading) {
    return (
      <div className={styles.page}>
        <div className={`${styles.sk} ${styles.skTitle}`} />
        <div className={styles.skRow}>
          <div className={`${styles.sk} ${styles.skInput}`} />
          <div className={`${styles.sk} ${styles.skBtn}`} />
        </div>
        <div className={styles.list}>
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className={`${styles.sk} ${styles.skCard}`} />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <h1 className={styles.h1}>Habits</h1>

      <form className={styles.addRow} onSubmit={addHabit}>
        <input
          className={styles.addInput}
          placeholder="New habit (e.g. Read 20 min)…"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className={styles.swatches}>
          {HABIT_COLORS.map((c) => (
            <button
              type="button"
              key={c}
              className={`${styles.swatch} ${color === c ? styles.swatchOn : ''}`}
              style={{ background: c }}
              onClick={() => setColor(c)}
              aria-label={`Color ${c}`}
            />
          ))}
        </div>
        <button className={styles.addBtn} type="submit">
          Add
        </button>
      </form>

      <div className={styles.list}>
        {habits.length === 0 && (
          <div className={styles.empty}>
            No habits yet. Add one to start a streak.
          </div>
        )}
        {habits.map((habit) => {
          const set = logsByHabit[habit.id] ?? new Set<string>()
          const doneToday = set.has(today)
          const streak = currentStreak(set)
          return (
            <div key={habit.id} className={styles.card}>
              <div className={styles.cardTop}>
                <button
                  className={`${styles.toggle} ${doneToday ? styles.toggleOn : ''}`}
                  style={
                    doneToday
                      ? { background: habit.color, borderColor: habit.color }
                      : { borderColor: habit.color }
                  }
                  onClick={() => toggleToday(habit)}
                  aria-label="Mark done today"
                >
                  {doneToday ? '✓' : ''}
                </button>
                <div className={styles.cardBody}>
                  <span className={styles.name}>{habit.name}</span>
                  <span className={styles.streak}>
                    {streak > 0 ? `🔥 ${streak} day streak` : 'No streak yet'}
                  </span>
                </div>
                <button
                  className={styles.focusBtn}
                  onClick={() =>
                    onFocus({ type: 'habit', id: habit.id, label: habit.name })
                  }
                  title="Start a focus session on this habit"
                >
                  ◐ Focus
                </button>
                <button
                  className={styles.del}
                  onClick={() => deleteHabit(habit.id)}
                  aria-label="Delete"
                >
                  ✕
                </button>
              </div>
              <div className={styles.week}>
                {week.map((d) => {
                  const on = set.has(d)
                  const label = new Date(d + 'T00:00:00').toLocaleDateString(
                    undefined,
                    { weekday: 'narrow' },
                  )
                  return (
                    <div key={d} className={styles.day}>
                      <span
                        className={styles.dayDot}
                        style={
                          on
                            ? { background: habit.color, borderColor: habit.color }
                            : undefined
                        }
                      />
                      <span className={styles.dayLabel}>{label}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
