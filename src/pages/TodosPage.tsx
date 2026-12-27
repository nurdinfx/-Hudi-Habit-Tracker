import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Calendar,
  Flag,
  ListTodo,
  Edit3,
} from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import type { TodoItem, TodoPriority } from '../types';
import { AnimatedCheck, Card, EmptyState, Modal } from '../components/ui';
import { cn, fireCelebration, triggerHaptic } from '../lib/utils';

const PRIORITY_META: Record<
  TodoPriority,
  { label: string; color: string; bg: string; ring: string }
> = {
  urgent: {
    label: 'Urgent',
    color: 'text-rose-400',
    bg: 'bg-rose-500/15',
    ring: 'border-rose-500/35',
  },
  high: {
    label: 'High',
    color: 'text-amber-400',
    bg: 'bg-amber-500/15',
    ring: 'border-amber-500/30',
  },
  medium: {
    label: 'Medium',
    color: 'text-cyan-400',
    bg: 'bg-cyan-500/15',
    ring: 'border-cyan-500/25',
  },
  low: {
    label: 'Low',
    color: 'text-slate-400',
    bg: 'bg-slate-500/15',
    ring: 'border-slate-500/20',
  },
};

export function TodosPage() {
  const { user, setUser } = useApp();
  const { pushToast } = useToast();
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [today, setToday] = useState('');
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'active' | 'important' | 'done'>('all');

  // Quick-add bar
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<TodoPriority>('high');

  // Full create/edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TodoItem | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TodoPriority>('high');
  const [category, setCategory] = useState('personal');
  const [dueDate, setDueDate] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api<{ todos: TodoItem[]; today: string }>('/api/todos');
      setTodos(res.todos);
      setToday(res.today);
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    try {
      const res = await api<{ todo: TodoItem }>('/api/todos', {
        method: 'POST',
        body: JSON.stringify({
          title: quickTitle.trim(),
          priority: quickPriority,
          dueDate: today || null,
        }),
      });
      setQuickTitle('');
      setTodos((prev) => [res.todo, ...prev]);
      load();
      pushToast({ title: 'Hawsha waa la daray!', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : undefined, variant: 'error' });
    }
  };

  const openEdit = (t: TodoItem) => {
    setEditing(t);
    setTitle(t.title);
    setDescription(t.description);
    setPriority(t.priority);
    setCategory(t.category);
    setDueDate(t.dueDate || '');
    setModalOpen(true);
  };

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setPriority('high');
    setCategory('work');
    setDueDate(today || '');
    setModalOpen(true);
  };

  const saveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        priority,
        category,
        dueDate: dueDate || null,
      };
      if (editing) {
        await api(`/api/todos/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        pushToast({ title: 'Hawsha waa la cusboonaysiiyay', variant: 'success' });
      } else {
        await api('/api/todos', { method: 'POST', body: JSON.stringify(payload) });
        pushToast({ title: 'Hawsha cusub waa la daray', variant: 'success' });
      }
      setModalOpen(false);
      load();
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : undefined, variant: 'error' });
    }
  };

  const toggleTodo = async (t: TodoItem) => {
    triggerHaptic(14);
    const nextCompleted = !t.completed;
    setTodos((prev) =>
      prev.map((x) => (x.id === t.id ? { ...x, completed: nextCompleted } : x))
    );
    if (nextCompleted) fireCelebration('small');
    try {
      const res = await api<{ todo: TodoItem; xp: { xp: number; level: number } | null }>(
        `/api/todos/${t.id}`,
        { method: 'PATCH', body: JSON.stringify({ completed: nextCompleted }) }
      );
      if (res.xp && user) setUser({ ...user, xp: res.xp.xp, level: res.xp.level });
      load();
    } catch {
      load();
    }
  };

  const deleteTodo = async (id: string) => {
    setTodos((prev) => prev.filter((t) => t.id !== id));
    await api(`/api/todos/${id}`, { method: 'DELETE' });
  };

  const moveWithinPriority = async (item: TodoItem, direction: -1 | 1) => {
    const group = todos.filter((t) => !t.completed && t.priority === item.priority);
    const idx = group.findIndex((t) => t.id === item.id);
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= group.length) return;

    const reordered = [...group];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, moved);

    const updates = reordered.map((t, i) => ({ id: t.id, sortOrder: i + 1 }));
    // Apply optimistically
    const orderMap = new Map(updates.map((u) => [u.id, u.sortOrder]));
    setTodos((prev) =>
      prev
        .map((t) => (orderMap.has(t.id) ? { ...t, sortOrder: orderMap.get(t.id)! } : t))
        .sort((a, b) => {
          if (a.completed !== b.completed) return a.completed ? 1 : -1;
          const rank: Record<TodoPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
          if (rank[a.priority] !== rank[b.priority]) return rank[a.priority] - rank[b.priority];
          return a.sortOrder - b.sortOrder;
        })
    );

    await api('/api/todos/reorder', {
      method: 'PATCH',
      body: JSON.stringify({ items: updates }),
    });
  };

  const completedCount = todos.filter((t) => t.completed).length;
  const totalCount = todos.length;
  const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const filtered = todos.filter((t) => {
    if (filter === 'active') return !t.completed;
    if (filter === 'important') return !t.completed && (t.priority === 'urgent' || t.priority === 'high');
    if (filter === 'done') return t.completed;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-500">
            Kala Horumarinta Hawlaha
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            To-Do List
          </h1>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition active:scale-95"
        >
          <Plus className="h-4 w-4" /> New Task
        </button>
      </div>

      {/* Progress Summary */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className="text-slate-600 dark:text-slate-300">
            {completedCount} / {totalCount} hawlood la qabtay
          </span>
          <span className="text-cyan-500">{pct}%</span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 0.5 }}
            className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-indigo-500"
          />
        </div>
      </Card>

      {/* Quick Add Bar */}
      <Card className="p-3 sm:p-4">
        <form onSubmit={handleQuickAdd} className="flex flex-col gap-2.5 sm:flex-row">
          <input
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder="Ku dar hawl cusub... (tusaale: Dhammee warbixinta)"
            className="min-h-[44px] flex-1 rounded-2xl border border-slate-300 bg-transparent px-4 py-2 text-sm outline-none focus:border-cyan-500 dark:border-slate-700"
          />
          <div className="flex gap-2">
            <select
              value={quickPriority}
              onChange={(e) => setQuickPriority(e.target.value as TodoPriority)}
              className="min-h-[44px] rounded-2xl border border-slate-300 bg-white px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="urgent">🔴 Urgent</option>
              <option value="high">🟠 High</option>
              <option value="medium">🔵 Medium</option>
              <option value="low">⚪ Low</option>
            </select>
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-500 px-5 text-xs font-bold text-slate-950 shadow-md transition active:scale-95"
            >
              <Plus className="h-4 w-4" /> Add
            </button>
          </div>
        </form>
      </Card>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'all', label: `All (${todos.length})` },
          { id: 'active', label: `Active (${todos.filter((t) => !t.completed).length})` },
          {
            id: 'important',
            label: `Urgent / High (${todos.filter((t) => !t.completed && (t.priority === 'urgent' || t.priority === 'high')).length})`,
          },
          { id: 'done', label: `Completed (${completedCount})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id as typeof filter)}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
              filter === tab.id
                ? 'bg-cyan-500 text-slate-950 shadow-sm'
                : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Prioritized Task List */}
      {loading ? (
        <div className="h-40 animate-pulse rounded-3xl bg-slate-200/60 dark:bg-slate-800/50" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<ListTodo className="h-7 w-7" />}
          title="Ma jiraan hawlo halkan ah"
          description="Ku dar hawlahaaga maanta oo u kala horumari sida ay u kala muhiimsan yihiin (Urgent → High → Medium → Low)."
        />
      ) : (
        <div className="space-y-2.5">
          <AnimatePresence mode="popLayout">
            {filtered.map((t) => {
              const pm = PRIORITY_META[t.priority];
              const sameGroup = todos.filter((x) => !x.completed && x.priority === t.priority);
              const posInGroup = sameGroup.findIndex((x) => x.id === t.id);
              const overdue = !t.completed && t.dueDate && today && t.dueDate < today;

              return (
                <motion.div
                  key={t.id}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                >
                  <Card
                    className={cn(
                      'flex items-start gap-3 border p-4 transition',
                      t.completed ? 'opacity-65' : pm.ring
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleTodo(t)}
                      className="mt-0.5 shrink-0 transition active:scale-90"
                      aria-label={`Toggle ${t.title}`}
                    >
                      <AnimatedCheck
                        checked={t.completed}
                        color={
                          t.priority === 'urgent'
                            ? '#FB7185'
                            : t.priority === 'high'
                              ? '#F59E0B'
                              : '#22D3EE'
                        }
                        size={26}
                      />
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p
                          className={cn(
                            'text-sm font-bold',
                            t.completed
                              ? 'text-slate-400 line-through'
                              : 'text-slate-900 dark:text-white'
                          )}
                        >
                          {t.title}
                        </p>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold',
                            pm.bg,
                            pm.color
                          )}
                        >
                          <Flag className="h-2.5 w-2.5" /> {pm.label}
                        </span>
                        {overdue && (
                          <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-400">
                            Overdue
                          </span>
                        )}
                      </div>
                      {t.description && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {t.description}
                        </p>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="capitalize">{t.category}</span>
                        {t.dueDate && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3" /> {t.dueDate}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Priority Reorder + Edit + Delete */}
                    <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                      {!t.completed && sameGroup.length > 1 && (
                        <div className="flex gap-0.5">
                          <button
                            type="button"
                            disabled={posInGroup <= 0}
                            onClick={() => moveWithinPriority(t, -1)}
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-25 dark:hover:bg-slate-800 dark:hover:text-white"
                            aria-label="Move up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={posInGroup >= sameGroup.length - 1}
                            onClick={() => moveWithinPriority(t, 1)}
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-25 dark:hover:bg-slate-800 dark:hover:text-white"
                            aria-label="Move down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                      <div className="flex gap-0.5">
                        <button
                          type="button"
                          onClick={() => openEdit(t)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                          aria-label="Edit task"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTodo(t.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                          aria-label="Delete task"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Task' : 'New Task'}
        subtitle="U kala horumari hawlaha sida ay u kala muhiimsan yihiin"
      >
        <form onSubmit={saveModal} className="space-y-4">
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Magaca hawsha (Task title)"
            className="w-full rounded-2xl border border-slate-300 bg-transparent px-4 py-2.5 text-sm dark:border-slate-700"
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Faahfaahin kooban (ikhtiyaari)"
            className="w-full rounded-2xl border border-slate-300 bg-transparent px-4 py-2.5 text-sm dark:border-slate-700"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-500">
                Muhiimadda (Priority)
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TodoPriority)}
                className="min-h-[44px] w-full rounded-2xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="urgent">🔴 Urgent (Degdeg ah)</option>
                <option value="high">🟠 High (Muhiim Sare)</option>
                <option value="medium">🔵 Medium (Dhexdhexaad)</option>
                <option value="low">⚪ Low (Caadi)</option>
              </select>
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-500">
                Taariikhda (Due Date)
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-2xl border border-slate-300 bg-transparent px-3.5 py-2 text-sm dark:border-slate-700"
              />
            </div>
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="min-h-[44px] w-full rounded-2xl border border-slate-300 bg-white px-3.5 py-2 text-sm capitalize dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="work">Work</option>
            <option value="personal">Personal</option>
            <option value="study">Study</option>
            <option value="health">Health</option>
            <option value="finance">Finance</option>
            <option value="worship">Worship</option>
          </select>
          <button
            type="submit"
            className="w-full rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 py-3 text-sm font-semibold text-white shadow-lg"
          >
            {editing ? 'Save Task' : 'Add Task'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
