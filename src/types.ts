export interface Category {
  id: string
  user_id: string
  name: string
  color: string
  created_at: string
}

export interface Todo {
  id: string
  user_id: string
  category_id: string | null
  title: string
  notes: string | null
  completed: boolean
  due_date: string | null
  created_at: string
}

/** A single line of a to-do's checklist (e.g. one item on a shopping list). */
export interface TodoItem {
  id: string
  user_id: string
  todo_id: string
  content: string
  completed: boolean
  position: number
  created_at: string
}

export interface Habit {
  id: string
  user_id: string
  name: string
  color: string
  created_at: string
}

export interface HabitLog {
  id: string
  user_id: string
  habit_id: string
  log_date: string
}

export interface PomodoroSession {
  id: string
  user_id: string
  todo_id: string | null
  habit_id: string | null
  label: string | null
  duration_minutes: number
  completed: boolean
  started_at: string
  ended_at: string | null
}

/** A todo or habit "starred" for a focus session. */
export interface FocusTarget {
  type: 'todo' | 'habit'
  id: string
  label: string
}

export type Tab = 'todos' | 'habits' | 'pomodoro'
