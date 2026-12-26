import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Download, Sparkles, ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { getBrowserTimezone, getTimezonesList } from '../lib/utils';
import type { User } from '../types';
import { InstallModal } from '../components/InstallModal';

const SOMALI_QUOTES = [
  'Maalin kasta noqo qof ka wanaagsan kii shalay.',
  'Guushu waxay ka bilaabataa caadooyinka yaryar.',
  'Naftaada dhis maanta, mustaqbalkaagana beddel.',
  'Ha sugin dhiirigelin, dhis nidaam.',
  'Joogtayntu waa furaha guusha.',
  'Hadafkaagu wuxuu u baahan yahay ficil, ma aha hadal.',
  'Maanta dadaal, berri isbeddel.',
  'Qofka aad rabto inaad noqoto maanta ayuu ku bilaabmaa.',
];

export function AuthPage() {
  const { setUser, promptInstall, isInstalled } = useApp();
  const { pushToast } = useToast();
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [timezone, setTimezone] = useState(() => getBrowserTimezone());
  const [loading, setLoading] = useState(false);

  // Rotating animated Somali quote index
  const [quoteIdx, setQuoteIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      setQuoteIdx((prev) => (prev + 1) % SOMALI_QUOTES.length);
    }, 4500);
    return () => clearInterval(id);
  }, [paused]);

  const nextQuote = () => setQuoteIdx((prev) => (prev + 1) % SOMALI_QUOTES.length);
  const prevQuote = () =>
    setQuoteIdx((prev) => (prev - 1 + SOMALI_QUOTES.length) % SOMALI_QUOTES.length);

  const timezones = getTimezonesList();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email, password } : { name, email, password, timezone };
      const res = await api<{ user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setUser(res.user);
      pushToast({
        title:
          mode === 'login'
            ? `Ku soo dhawoow mar kale, ${res.user.name.split(' ')[0]}!`
            : 'Akoonkaaga waa la sameeyay!',
        message: 'Hudi-Habit-Tracker waa diyaar.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: mode === 'login' ? 'Sign in failed' : 'Registration failed',
        message: err instanceof Error ? err.message : 'Please try again',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const activeQuote = SOMALI_QUOTES[quoteIdx];
  const quoteWords = activeQuote.split(' ');

  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-[#070B14] px-4 py-10 text-slate-100 pt-safe pb-safe">
      {/* Ambient Luxury Background */}
      <div className="pointer-events-none fixed inset-0">
        <div className="mesh-orb absolute -left-24 -top-10 h-[500px] w-[500px] rounded-full bg-emerald-500/14 blur-[140px]" />
        <div className="mesh-orb-delayed absolute -right-24 bottom-0 h-[480px] w-[480px] rounded-full bg-cyan-500/16 blur-[140px]" />
        <div className="mesh-orb absolute left-1/3 top-1/2 h-[320px] w-[320px] rounded-full bg-indigo-500/12 blur-[120px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 grid w-full max-w-5xl items-center gap-8 lg:grid-cols-2 lg:gap-12"
      >
        {/* Left Hero: Hudi-Habit-Tracker Brand + Animated Somali Quotes */}
        <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
          <motion.div
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5 }}
            className="inline-flex items-center gap-3.5"
          >
            <div className="relative">
              <div className="absolute -inset-1 rounded-[20px] bg-gradient-to-tr from-emerald-400 via-cyan-400 to-indigo-500 opacity-50 blur-md" />
              <img
                src="/icons/icon-192x192.png"
                alt="Hudi-Habit-Tracker Icon"
                className="relative h-14 w-14 rounded-2xl shadow-2xl ring-1 ring-white/15"
              />
            </div>
            <div className="text-left">
              <p className="font-display text-2xl font-bold tracking-tight text-white">
                Hudi-Habit-Tracker
              </p>
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-400">
                <Sparkles className="h-3 w-3" /> Caadooyinka • Guusha
              </p>
            </div>
          </motion.div>

          {/* Animated Hero Quote Stage */}
          <div
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            className="relative mt-7 w-full rounded-[28px] border border-white/10 bg-slate-900/55 p-6 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-7"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                {String(quoteIdx + 1).padStart(2, '0')} / {String(SOMALI_QUOTES.length).padStart(2, '0')}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={prevQuote}
                  aria-label="Previous quote"
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 text-slate-300 transition hover:border-cyan-400/50 hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={nextQuote}
                  aria-label="Next quote"
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 text-slate-300 transition hover:border-cyan-400/50 hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="min-h-[120px] sm:min-h-[132px] flex items-center">
              <AnimatePresence mode="wait">
                <motion.h1
                  key={quoteIdx}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  variants={{
                    hidden: { opacity: 0 },
                    visible: {
                      opacity: 1,
                      transition: { staggerChildren: 0.045 },
                    },
                    exit: { opacity: 0, y: -12, transition: { duration: 0.22 } },
                  }}
                  className="font-display text-2xl font-bold leading-snug tracking-tight sm:text-3xl"
                >
                  {quoteWords.map((word, idx) => (
                    <motion.span
                      key={`${quoteIdx}-${idx}`}
                      variants={{
                        hidden: { opacity: 0, y: 14, filter: 'blur(6px)' },
                        visible: {
                          opacity: 1,
                          y: 0,
                          filter: 'blur(0px)',
                          transition: { duration: 0.38, ease: [0.22, 1, 0.36, 1] },
                        },
                      }}
                      className={
                        idx >= Math.max(1, quoteWords.length - 2)
                          ? 'mr-2 inline-block bg-gradient-to-r from-emerald-300 via-cyan-300 to-indigo-400 bg-clip-text text-transparent'
                          : 'mr-2 inline-block text-white'
                      }
                    >
                      {word}
                    </motion.span>
                  ))}
                </motion.h1>
              </AnimatePresence>
            </div>

            {/* Progress Bar */}
            <div className="mt-5 h-1 w-full overflow-hidden rounded-full bg-slate-800">
              <motion.div
                key={`bar-${quoteIdx}-${paused}`}
                initial={{ width: '0%' }}
                animate={{ width: paused ? undefined : '100%' }}
                transition={{ duration: 4.5, ease: 'linear' }}
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-indigo-500"
              />
            </div>

            {/* All 8 Quotes Interactive List */}
            <div className="mt-5 grid gap-1.5 sm:grid-cols-2">
              {SOMALI_QUOTES.map((q, i) => {
                const active = i === quoteIdx;
                return (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQuoteIdx(i)}
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-left text-[11px] leading-snug transition ${
                      active
                        ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-200 shadow-sm'
                        : 'border-white/5 bg-slate-950/40 text-slate-400 hover:border-white/15 hover:text-slate-200'
                    }`}
                  >
                    <span
                      className={`font-bold shrink-0 ${
                        active ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {i + 1}.
                    </span>
                    <span className="line-clamp-2">{q}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {!isInstalled && (
            <button
              type="button"
              onClick={promptInstall}
              className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <Download className="h-3.5 w-3.5" /> Install Hudi-Habit-Tracker on this device
            </button>
          )}
        </div>

        {/* Right Auth Card */}
        <div className="rounded-[30px] border border-white/10 bg-slate-900/80 p-6 shadow-2xl shadow-black/50 backdrop-blur-xl sm:p-8">
          <div className="mb-6 grid grid-cols-2 gap-1 rounded-2xl bg-slate-950/80 p-1">
            {(['register', 'login'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`relative rounded-xl py-2.5 text-xs font-semibold transition ${
                  mode === m ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode === m && (
                  <motion.span
                    layoutId="auth-mode-pill"
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-emerald-500/25 via-cyan-500/25 to-indigo-500/25 ring-1 ring-emerald-400/35"
                  />
                )}
                <span className="relative z-10">
                  {m === 'register' ? 'Create Account' : 'Sign In'}
                </span>
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Magacaaga (Full Name)
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="tusaale: Mohamed Ali"
                  className="w-full rounded-2xl border border-slate-700/80 bg-slate-950/70 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className="w-full rounded-2xl border border-slate-700/80 bg-slate-950/70 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                className="w-full rounded-2xl border border-slate-700/80 bg-slate-950/70 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Timezone (waqtiga dhabta ah &amp; xasuusinta)
                </label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full rounded-2xl border border-slate-700/80 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20"
                >
                  {timezones.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 via-cyan-500 to-indigo-500 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:opacity-95 active:scale-[0.98] disabled:opacity-60"
            >
              {loading
                ? 'Please wait...'
                : mode === 'register'
                  ? 'Bilow Hudi-Habit-Tracker'
                  : 'Gal Hudi-Habit-Tracker'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-500">
            Xogtaada caadooyinka, hadafyada iyo ogeysiisyada si gaar ah ayaa loogu kaydiyaa akoonkaaga.
          </p>
        </div>
      </motion.div>

      <InstallModal />
    </div>
  );
}
