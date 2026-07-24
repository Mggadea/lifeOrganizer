import { useState } from 'react'
import { useAuth } from './contexts/AuthContext'
import { isSupabaseConfigured } from './supabaseClient'
import AuthScreen from './components/Auth/AuthScreen'
import TodosPage from './components/Todos/TodosPage'
import HabitsPage from './components/Habits/HabitsPage'
import PomodoroPage from './components/Pomodoro/PomodoroPage'
import type { FocusTarget, Tab } from './types'
import styles from './App.module.css'

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'todos', label: 'To-dos', icon: '✓' },
  { id: 'habits', label: 'Habits', icon: '↻' },
  { id: 'pomodoro', label: 'Focus', icon: '◐' },
]

export default function App() {
  const { session, loading, signOut } = useAuth()
  const [tab, setTab] = useState<Tab>('todos')
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null)

  if (!isSupabaseConfigured) {
    return (
      <div className={styles.notice}>
        <div className={styles.noticeCard}>
          <h1>Almost there</h1>
          <p>
            Supabase isn't configured yet. Copy <code>.env.example</code> to{' '}
            <code>.env</code>, add your project URL and anon key, then restart{' '}
            <code>npm run dev</code>.
          </p>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className={styles.notice}>
        <div className={styles.spinner} />
      </div>
    )
  }

  if (!session) {
    return <AuthScreen />
  }

  // Called from Todos / Habits to "star" an item and jump into a focus session.
  const startFocus = (target: FocusTarget) => {
    setFocusTarget(target)
    setTab('pomodoro')
  }

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <span className={styles.brandMark}>◆</span>
          <span>Life Organizer</span>
        </div>
        <button className={styles.signOut} onClick={signOut}>
          Sign out
        </button>
      </header>

      {/* Pages stay mounted and are toggled with CSS so switching tabs is
          instant and never re-triggers a loading state. */}
      <main className={styles.main}>
        <div hidden={tab !== 'todos'}>
          <TodosPage onFocus={startFocus} />
        </div>
        <div hidden={tab !== 'habits'}>
          <HabitsPage onFocus={startFocus} />
        </div>
        <div hidden={tab !== 'pomodoro'}>
          <PomodoroPage
            active={tab === 'pomodoro'}
            focusTarget={focusTarget}
            onClearFocus={() => setFocusTarget(null)}
          />
        </div>
      </main>

      <nav className={styles.nav}>
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`${styles.navBtn} ${tab === t.id ? styles.navActive : ''}`}
            onClick={() => setTab(t.id)}
          >
            <span className={styles.navIcon}>{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
