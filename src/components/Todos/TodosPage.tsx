import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { supabase } from '../../supabaseClient'
import { useAuth } from '../../contexts/AuthContext'
import type { Category, FocusTarget, Todo, TodoItem } from '../../types'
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

/** How long to wait after the last keystroke before saving a note. */
const NOTES_SAVE_DELAY = 700

export default function TodosPage({
  onFocus,
}: {
  onFocus: (target: FocusTarget) => void
}) {
  const { user } = useAuth()
  const [categories, setCategories] = useState<Category[]>([])
  const [todos, setTodos] = useState<Todo[]>([])
  const [todoItems, setTodoItems] = useState<TodoItem[]>([])
  // False when the todo_items table is missing (migration not run yet).
  const [checklistReady, setChecklistReady] = useState(true)
  const [loading, setLoading] = useState(true)

  const [title, setTitle] = useState('')
  // The active filter chip doubles as the target category for new tasks.
  const [filter, setFilter] = useState<string>('all')
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [showAddCategory, setShowAddCategory] = useState(false)
  const [newCategory, setNewCategory] = useState('')
  const [newColor, setNewColor] = useState(CATEGORY_COLORS[0])

  // Details panel: which tasks are open, plus their in-progress inputs.
  const [openIds, setOpenIds] = useState<Set<string>>(new Set())
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({})
  const [itemDrafts, setItemDrafts] = useState<Record<string, string>>({})
  const noteTimers = useRef<Record<string, number>>({})
  // Mirrors noteDrafts so a pending save can read the latest text synchronously.
  const noteDraftsRef = useRef<Record<string, string>>({})

  const load = async () => {
    const [{ data: cats }, { data: t }, { data: items, error: itemsError }] =
      await Promise.all([
        supabase.from('categories').select('*').order('created_at'),
        supabase
          .from('todos')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase.from('todo_items').select('*').order('position'),
      ])
    setCategories(cats ?? [])
    setTodos(t ?? [])
    if (itemsError) setChecklistReady(false)
    else setTodoItems(items ?? [])
    setLoading(false)
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Flush any pending note save when the page goes away.
  useEffect(() => {
    const timers = noteTimers.current
    return () => {
      Object.values(timers).forEach((id) => window.clearTimeout(id))
    }
  }, [])

  const categoryById = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c])),
    [categories],
  )

  const itemsByTodo = useMemo(() => {
    const map: Record<string, TodoItem[]> = {}
    for (const item of todoItems) {
      ;(map[item.todo_id] ??= []).push(item)
    }
    for (const list of Object.values(map)) {
      list.sort((a, b) => a.position - b.position)
    }
    return map
  }, [todoItems])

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

  const activeCategory = filter === 'all' ? undefined : categoryById[filter]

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
        // Created in whichever category the tab selector is on ("All" → none).
        category_id: filter === 'all' ? null : filter,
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
    // Rows in todo_items cascade in the DB; drop them locally too.
    setTodoItems((prev) => prev.filter((i) => i.todo_id !== id))
    await supabase.from('todos').delete().eq('id', id)
  }

  // ---- details: notes -------------------------------------------------

  const toggleDetails = (todo: Todo) => {
    const next = new Set(openIds)
    if (next.has(todo.id)) {
      next.delete(todo.id)
      flushNotes(todo.id)
    } else {
      next.add(todo.id)
      if (!(todo.id in noteDraftsRef.current)) {
        noteDraftsRef.current[todo.id] = todo.notes ?? ''
        setNoteDrafts({ ...noteDraftsRef.current })
      }
    }
    setOpenIds(next)
  }

  const saveNotes = async (todoId: string, raw: string) => {
    const next = raw.trim() ? raw : null
    setTodos((prev) =>
      prev.map((t) => (t.id === todoId ? { ...t, notes: next } : t)),
    )
    await supabase.from('todos').update({ notes: next }).eq('id', todoId)
  }

  const changeNotes = (todoId: string, value: string) => {
    noteDraftsRef.current[todoId] = value
    setNoteDrafts({ ...noteDraftsRef.current })
    window.clearTimeout(noteTimers.current[todoId])
    noteTimers.current[todoId] = window.setTimeout(() => {
      delete noteTimers.current[todoId]
      saveNotes(todoId, value)
    }, NOTES_SAVE_DELAY)
  }

  /** Write a pending note straight away (on blur / when collapsing). */
  const flushNotes = (todoId: string) => {
    if (!noteTimers.current[todoId]) return
    window.clearTimeout(noteTimers.current[todoId])
    delete noteTimers.current[todoId]
    const draft = noteDraftsRef.current[todoId]
    if (draft !== undefined) saveNotes(todoId, draft)
  }

  // ---- details: checklist ---------------------------------------------

  const addChecklistItems = async (todoId: string, raw: string) => {
    // A pasted list adds one item per line, so a shopping list goes in at once.
    const lines = raw
      .split('\n')
      .map((l) => l.replace(/^[-*•\s]+/, '').trim())
      .filter(Boolean)
    if (!lines.length || !user) return
    const existing = itemsByTodo[todoId] ?? []
    const base = existing.reduce((max, i) => Math.max(max, i.position), -1) + 1
    const { data, error } = await supabase
      .from('todo_items')
      .insert(
        lines.map((content, i) => ({
          user_id: user.id,
          todo_id: todoId,
          content,
          position: base + i,
        })),
      )
      .select()
    if (!error && data) {
      setTodoItems((prev) => [...prev, ...data])
      setItemDrafts((prev) => ({ ...prev, [todoId]: '' }))
    }
  }

  const submitChecklistItem = (e: FormEvent, todoId: string) => {
    e.preventDefault()
    addChecklistItems(todoId, itemDrafts[todoId] ?? '')
  }

  const toggleChecklistItem = async (item: TodoItem) => {
    const next = !item.completed
    setTodoItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, completed: next } : i)),
    )
    await supabase
      .from('todo_items')
      .update({ completed: next })
      .eq('id', item.id)
  }

  const deleteChecklistItem = async (item: TodoItem) => {
    setTodoItems((prev) => prev.filter((i) => i.id !== item.id))
    await supabase.from('todo_items').delete().eq('id', item.id)
  }

  const clearCheckedItems = async (todoId: string) => {
    const done = (itemsByTodo[todoId] ?? []).filter((i) => i.completed)
    if (!done.length) return
    const ids = done.map((i) => i.id)
    setTodoItems((prev) => prev.filter((i) => !ids.includes(i.id)))
    await supabase.from('todo_items').delete().in('id', ids)
  }

  // ---------------------------------------------------------------------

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

      <form className={styles.addRow} onSubmit={addTodo}>
        <input
          className={styles.addInput}
          placeholder={
            activeCategory
              ? `Add a task to ${activeCategory.name}…`
              : 'Add a task…'
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button className={styles.addBtn} type="submit">
          Add
        </button>
      </form>

      <ul className={styles.list}>
        {visibleTodos.length === 0 && (
          <li className={styles.empty}>Nothing here yet. Add a task above.</li>
        )}
        {visibleTodos.map((todo) => {
          const cat = todo.category_id
            ? categoryById[todo.category_id]
            : undefined
          const checklist = itemsByTodo[todo.id] ?? []
          const doneCount = checklist.filter((i) => i.completed).length
          const hasNotes = Boolean(todo.notes?.trim())
          const open = openIds.has(todo.id)
          return (
            <li
              key={todo.id}
              className={`${styles.item} ${todo.completed ? styles.done : ''} ${
                pickedId === todo.id ? styles.picked : ''
              }`}
            >
              <div className={styles.itemRow}>
                <button
                  className={styles.check}
                  onClick={() => toggleTodo(todo)}
                  aria-label="Toggle complete"
                >
                  {todo.completed ? '✓' : ''}
                </button>
                <div className={styles.itemBody}>
                  <span className={styles.itemTitle}>{todo.title}</span>
                  <div className={styles.itemMeta}>
                    {cat && (
                      <span className={styles.tag} style={{ color: cat.color }}>
                        <span
                          className={styles.dot}
                          style={{ background: cat.color }}
                        />
                        {cat.name}
                      </span>
                    )}
                    {checklist.length > 0 && (
                      <span className={styles.badge}>
                        ☑ {doneCount}/{checklist.length}
                      </span>
                    )}
                    {hasNotes && <span className={styles.badge}>📝 Note</span>}
                  </div>
                </div>
                <button
                  className={`${styles.detailsBtn} ${open ? styles.detailsBtnOn : ''}`}
                  onClick={() => toggleDetails(todo)}
                  aria-expanded={open}
                  title={open ? 'Hide details' : 'Add details'}
                >
                  {open ? '▾' : '▸'} Details
                </button>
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
              </div>

              {open && (
                <div className={styles.details}>
                  <textarea
                    className={styles.notes}
                    placeholder="Notes — address, phone number, anything worth remembering…"
                    rows={3}
                    value={noteDrafts[todo.id] ?? todo.notes ?? ''}
                    onChange={(e) => changeNotes(todo.id, e.target.value)}
                    onBlur={() => flushNotes(todo.id)}
                  />

                  {checklistReady ? (
                    <>
                      <div className={styles.checklistHead}>
                        <span className={styles.checklistLabel}>
                          Checklist
                          {checklist.length > 0 &&
                            ` · ${doneCount}/${checklist.length}`}
                        </span>
                        {doneCount > 0 && (
                          <button
                            className={styles.clearBtn}
                            onClick={() => clearCheckedItems(todo.id)}
                          >
                            Clear checked
                          </button>
                        )}
                      </div>

                      {checklist.length > 0 && (
                        <ul className={styles.checklist}>
                          {checklist.map((item) => (
                            <li key={item.id} className={styles.checkItem}>
                              <button
                                className={`${styles.miniCheck} ${
                                  item.completed ? styles.miniCheckOn : ''
                                }`}
                                onClick={() => toggleChecklistItem(item)}
                                aria-label={`Toggle ${item.content}`}
                              >
                                {item.completed ? '✓' : ''}
                              </button>
                              <span
                                className={`${styles.checkText} ${
                                  item.completed ? styles.checkTextDone : ''
                                }`}
                              >
                                {item.content}
                              </span>
                              <button
                                className={styles.del}
                                onClick={() => deleteChecklistItem(item)}
                                aria-label={`Delete ${item.content}`}
                              >
                                ✕
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}

                      <form
                        className={styles.checkAddRow}
                        onSubmit={(e) => submitChecklistItem(e, todo.id)}
                      >
                        <input
                          className={styles.checkAddInput}
                          placeholder="Add an item (e.g. Milk)…"
                          value={itemDrafts[todo.id] ?? ''}
                          onChange={(e) =>
                            setItemDrafts((prev) => ({
                              ...prev,
                              [todo.id]: e.target.value,
                            }))
                          }
                          onPaste={(e) => {
                            const text = e.clipboardData.getData('text')
                            if (!text.includes('\n')) return
                            // Multi-line paste → one checklist item per line.
                            e.preventDefault()
                            addChecklistItems(todo.id, text)
                          }}
                        />
                        <button className={styles.checkAddBtn} type="submit">
                          Add
                        </button>
                      </form>
                    </>
                  ) : (
                    <p className={styles.hint}>
                      Checklists need one more table — run{' '}
                      <code>supabase/migrations/001_todo_items.sql</code> in the
                      Supabase SQL editor, then reload.
                    </p>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {/* Pinned above the bottom nav so the dice is reachable at any scroll
          position; the pick itself surfaces right on top of the button. */}
      <div className={styles.dock}>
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
        <button className={styles.randomBtn} onClick={pickRandom}>
          🎲 {pickedTodo ? 'Pick another task' : 'Pick a random task'}
        </button>
      </div>
    </div>
  )
}
