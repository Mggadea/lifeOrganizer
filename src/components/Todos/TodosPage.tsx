import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../../supabaseClient'
import { useAuth } from '../../contexts/AuthContext'
import type { Category, FocusTarget, Todo } from '../../types'
import styles from './TodosPage.module.css'

const CATEGORY_COLORS = [
  '#2563eb',
  '#7c3aed',
  '#059669',
  '#d97706',
  '#dc2626',
  '#db2777',
  '#0891b2',
  '#64748b',
]

export default function TodosPage({
  onFocus,
}: {
  onFocus: (target: FocusTarget) => void
}) {
  const { user } = useAuth()
  const [categories, setCategories] = useState<Category[]>([])
  const [todos, setTodos] = useState<Todo[]>([])
  const [loading, setLoading] = useState(true)

  const [title, setTitle] = useState('')
  const [categoryId, setCategoryId] = useState<string>('')
  const [filter, setFilter] = useState<string>('all')
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [showAddCategory, setShowAddCategory] = useState(false)
  const [newCategory, setNewCategory] = useState('')
  const [newColor, setNewColor] = useState(CATEGORY_COLORS[0])

  const load = async () => {
    const [{ data: cats }, { data: t }] = await Promise.all([
      supabase.from('categories').select('*').order('created_at'),
      supabase.from('todos').select('*').order('created_at', { ascending: false }),
    ])
    setCategories(cats ?? [])
    setTodos(t ?? [])
    if (cats && cats.length && !categoryId) setCategoryId(cats[0].id)
    setLoading(false)
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const categoryById = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c])),
    [categories],
  )

  const visibleTodos = useMemo(() => {
    const list =
      filter === 'all'
        ? todos
        : todos.filter((t) => t.category_id === filter)
    // incomplete first, then completed
    return [...list].sort(
      (a, b) => Number(a.completed) - Number(b.completed),
    )
  }, [todos, filter])

  const pickedTodo = pickedId
    ? (todos.find((t) => t.id === pickedId && !t.completed) ?? null)
    : null

  const pickRandom = () => {
    const pool = visibleTodos.filter((t) => !t.completed)
    if (pool.length === 0) {
      setPickedId(null)
      window.alert('No open tasks to pick from — add one or clear the filter.')
      return
    }
    const choice = pool[Math.floor(Math.random() * pool.length)]
    setPickedId(choice.id)
  }

  const addTodo = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed || !user) return
    const { data, error } = await supabase
      .from('todos')
      .insert({
        user_id: user.id,
        title: trimmed,
        category_id: categoryId || null,
      })
      .select()
      .single()
    if (!error && data) {
      setTodos((prev) => [data, ...prev])
      setTitle('')
    }
  }

  const toggleTodo = async (todo: Todo) => {
    const next = !todo.completed
    setTodos((prev) =>
      prev.map((t) => (t.id === todo.id ? { ...t, completed: next } : t)),
    )
    await supabase.from('todos').update({ completed: next }).eq('id', todo.id)
  }

  const deleteTodo = async (id: string) => {
    setTodos((prev) => prev.filter((t) => t.id !== id))
    await supabase.from('todos').delete().eq('id', id)
  }

  const addCategory = async (e: FormEvent) => {
    e.preventDefault()
    const name = newCategory.trim()
    if (!name || !user) return
    const { data, error } = await supabase
      .from('categories')
      .insert({ user_id: user.id, name, color: newColor })
      .select()
      .single()
    if (!error && data) {
      setCategories((prev) => [...prev, data])
      setNewCategory('')
    }
  }

  const deleteCategory = async (cat: Category) => {
    if (
      !window.confirm(
        `Delete the "${cat.name}" category? Its tasks are kept but become uncategorized.`,
      )
    )
      return
    setCategories((prev) => prev.filter((c) => c.id !== cat.id))
    // Tasks keep existing but lose the link (schema: on delete set null).
    setTodos((prev) =>
      prev.map((t) =>
        t.category_id === cat.id ? { ...t, category_id: null } : t,
      ),
    )
    if (filter === cat.id) setFilter('all')
    if (categoryId === cat.id) setCategoryId('')
    await supabase.from('categories').delete().eq('id', cat.id)
  }

  if (loading) {
    return (
      <div className={styles.page}>
        <div className={`${styles.sk} ${styles.skTitle}`} />
        <div className={styles.skRow}>
          <div className={`${styles.sk} ${styles.skInput}`} />
          <div className={`${styles.sk} ${styles.skBtn}`} />
        </div>
        <div className={styles.skChips}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className={`${styles.sk} ${styles.skChip}`} />
          ))}
        </div>
        <div className={styles.list}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className={`${styles.sk} ${styles.skItem}`} />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <h1 className={styles.h1}>To-dos</h1>

      <form className={styles.addRow} onSubmit={addTodo}>
        <input
          className={styles.addInput}
          placeholder="Add a task…"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <select
          className={styles.select}
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
        >
          <option value="">No category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button className={styles.addBtn} type="submit">
          Add
        </button>
      </form>

      <div className={styles.toolbar}>
        <button className={styles.randomBtn} onClick={pickRandom}>
          🎲 Pick a random task
        </button>
      </div>

      {pickedTodo && (
        <div className={styles.pickBanner}>
          <div className={styles.pickText}>
            <span className={styles.pickKicker}>Do this now</span>
            <span className={styles.pickTitle}>{pickedTodo.title}</span>
          </div>
          <div className={styles.pickActions}>
            <button
              className={styles.pickFocus}
              onClick={() =>
                onFocus({
                  type: 'todo',
                  id: pickedTodo.id,
                  label: pickedTodo.title,
                })
              }
            >
              ◐ Focus
            </button>
            <button
              className={styles.pickDone}
              onClick={() => {
                toggleTodo(pickedTodo)
                setPickedId(null)
              }}
            >
              ✓ Done
            </button>
            <button className={styles.pickAgain} onClick={pickRandom}>
              🎲 Again
            </button>
            <button
              className={styles.pickClose}
              onClick={() => setPickedId(null)}
              aria-label="Dismiss"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <div className={styles.filters}>
        <button
          className={`${styles.chip} ${filter === 'all' ? styles.chipActive : ''}`}
          onClick={() => setFilter('all')}
        >
          All
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            className={`${styles.chip} ${filter === c.id ? styles.chipActive : ''}`}
            onClick={() => setFilter(c.id)}
          >
            <span className={styles.dot} style={{ background: c.color }} />
            {c.name}
          </button>
        ))}
        <button
          className={styles.chipAdd}
          onClick={() => setShowAddCategory((v) => !v)}
          title="Add category"
        >
          + Category
        </button>
      </div>

      {showAddCategory && (
        <form className={styles.newCategory} onSubmit={addCategory}>
          <input
            className={styles.addInput}
            placeholder="Category name (e.g. Errands)"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            autoFocus
          />
          <div className={styles.swatches}>
            {CATEGORY_COLORS.map((c) => (
              <button
                type="button"
                key={c}
                className={`${styles.swatch} ${newColor === c ? styles.swatchOn : ''}`}
                style={{ background: c }}
                onClick={() => setNewColor(c)}
              />
            ))}
          </div>
          <button className={styles.addBtn} type="submit">
            Save
          </button>
        </form>
      )}

      {showAddCategory && categories.length > 0 && (
        <ul className={styles.manageList}>
          {categories.map((c) => (
            <li key={c.id} className={styles.manageItem}>
              <span className={styles.dot} style={{ background: c.color }} />
              <span className={styles.manageName}>{c.name}</span>
              <button
                className={styles.del}
                onClick={() => deleteCategory(c)}
                aria-label={`Delete ${c.name}`}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      <ul className={styles.list}>
        {visibleTodos.length === 0 && (
          <li className={styles.empty}>Nothing here yet. Add a task above.</li>
        )}
        {visibleTodos.map((todo) => {
          const cat = todo.category_id
            ? categoryById[todo.category_id]
            : undefined
          return (
            <li
              key={todo.id}
              className={`${styles.item} ${todo.completed ? styles.done : ''} ${
                pickedId === todo.id ? styles.picked : ''
              }`}
            >
              <button
                className={styles.check}
                onClick={() => toggleTodo(todo)}
                aria-label="Toggle complete"
              >
                {todo.completed ? '✓' : ''}
              </button>
              <div className={styles.itemBody}>
                <span className={styles.itemTitle}>{todo.title}</span>
                {cat && (
                  <span className={styles.tag} style={{ color: cat.color }}>
                    <span
                      className={styles.dot}
                      style={{ background: cat.color }}
                    />
                    {cat.name}
                  </span>
                )}
              </div>
              {!todo.completed && (
                <button
                  className={styles.focusBtn}
                  onClick={() =>
                    onFocus({ type: 'todo', id: todo.id, label: todo.title })
                  }
                  title="Start a focus session on this task"
                >
                  ◐ Focus
                </button>
              )}
              <button
                className={styles.del}
                onClick={() => deleteTodo(todo.id)}
                aria-label="Delete"
              >
                ✕
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
