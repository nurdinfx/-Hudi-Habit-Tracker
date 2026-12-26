import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Share,
  PlusSquare,
  Smartphone,
  Bell,
  Download,
  CheckCircle2,
  Monitor,
  Menu,
  Sparkles,
} from 'lucide-react';
import { Modal } from './ui';
import { useApp } from '../contexts/AppContext';
import { cn } from '../lib/utils';

export function InstallModal() {
  const { installGuideOpen, setInstallGuideOpen, platform, canInstallNative, promptInstall, isInstalled } = useApp();
  const [tab, setTab] = useState<'iphone' | 'android' | 'desktop'>(
    platform.isIOS ? 'iphone' : platform.isAndroid || platform.isSamsung ? 'android' : 'iphone'
  );

  return (
    <Modal
      open={installGuideOpen}
      onClose={() => setInstallGuideOpen(false)}
      title="Install Hudi-Habit-Tracker"
      subtitle="Add Hudi-Habit-Tracker to your home screen — no App Store or Play Store required"
    >
      <div className="mb-4 flex items-center gap-3 rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-3.5">
        <img
          src="/icons/icon-192x192.png"
          alt="Hudi-Habit-Tracker icon"
          className="h-14 w-14 rounded-2xl shadow-lg shadow-cyan-500/20"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-base font-bold text-slate-900 dark:text-white">
              Hudi-Habit-Tracker
            </span>
            {isInstalled && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                <CheckCircle2 className="h-3 w-3" /> Installed
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Habits • Goals • Challenges • Push Alerts
          </p>
          {canInstallNative && !isInstalled && (
            <button
              type="button"
              onClick={promptInstall}
              className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-3 py-1.5 text-xs font-semibold text-white shadow-md shadow-cyan-500/20 transition active:scale-95"
            >
              <Download className="h-3.5 w-3.5" /> Install Now
            </button>
          )}
        </div>
      </div>

      {/* Platform Switcher */}
      <div className="mb-4 grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800/80">
        {[
          { id: 'iphone', label: 'iPhone / iPad', icon: Smartphone },
          { id: 'android', label: 'Samsung / Android', icon: Smartphone },
          { id: 'desktop', label: 'Desktop', icon: Monitor },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={cn(
                'relative flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold transition',
                active
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              )}
            >
              {active && (
                <motion.span
                  layoutId="install-tab-pill"
                  className="absolute inset-0 rounded-xl bg-white shadow-sm dark:bg-slate-900"
                />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5" />
              <span className="relative z-10 truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'iphone' && (
        <div className="space-y-3">
          {[
            {
              step: '1',
              icon: <Sparkles className="h-4 w-4 text-cyan-400" />,
              title: 'Open Hudi-Habit-Tracker in Safari',
              desc: 'Use Apple Safari on your iPhone or iPad (other iOS browsers cannot install Home Screen web apps).',
            },
            {
              step: '2',
              icon: <Share className="h-4 w-4 text-indigo-400" />,
              title: 'Tap the Share button',
              desc: 'Tap the square Share icon with the arrow pointing up at the bottom toolbar of Safari.',
            },
            {
              step: '3',
              icon: <PlusSquare className="h-4 w-4 text-emerald-400" />,
              title: 'Select "Add to Home Screen"',
              desc: 'Scroll down in the Share menu, tap "Add to Home Screen", then tap "Add" in the top-right corner.',
            },
            {
              step: '4',
              icon: <Smartphone className="h-4 w-4 text-cyan-400" />,
              title: 'Launch from Home Screen',
              desc: 'Hudi-Habit-Tracker appears with its custom icon and opens full-screen like a native iOS app.',
            },
          ].map((s) => (
            <div
              key={s.step}
              className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 text-xs font-bold text-cyan-500">
                {s.step}
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {s.icon} {s.title}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {s.desc}
                </p>
              </div>
            </div>
          ))}

          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
            <Bell className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <p>
              <strong>Important for iPhone Push Notifications:</strong> Apple requires iOS 16.4+ and
              that Hudi-Habit-Tracker be installed to your Home Screen first. Open the installed app icon, then
              enable Push Notifications inside Profile or Notifications.
            </p>
          </div>
        </div>
      )}

      {tab === 'android' && (
        <div className="space-y-3">
          {[
            {
              step: '1',
              icon: <Download className="h-4 w-4 text-emerald-400" />,
              title: 'Chrome or Samsung Internet',
              desc: 'When supported, tap the "Install Hudi-Habit-Tracker" button at the top bar or inside this modal.',
            },
            {
              step: '2',
              icon: <Menu className="h-4 w-4 text-cyan-400" />,
              title: 'Manual Option (Samsung Internet)',
              desc: 'Tap the menu icon (☰) → "Add page to" → "Home screen" to place the Hudi-Habit-Tracker icon on your launcher.',
            },
            {
              step: '3',
              icon: <Smartphone className="h-4 w-4 text-indigo-400" />,
              title: 'Manual Option (Google Chrome)',
              desc: 'Tap the three dots (⋮) → "Install app" or "Add to Home screen" and confirm.',
            },
          ].map((s) => (
            <div
              key={s.step}
              className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-xs font-bold text-emerald-500">
                {s.step}
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {s.icon} {s.title}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {s.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'desktop' && (
        <div className="space-y-3">
          <div className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-xs font-bold text-indigo-400">
              1
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Chrome or Edge Address Bar
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Click the install icon in the right side of the browser address bar or use the
                "Install App" button in the Hudi-Habit-Tracker sidebar/header.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 text-xs font-bold text-cyan-400">
              2
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Dedicated App Window & Real Notifications
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Hudi-Habit-Tracker runs standalone with app shortcuts, offline caching, and desktop Web Push
                reminders.
              </p>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
