import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Trophy, Lock, Sparkles, Flame, Crown, Target, Award, Zap, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api';
import type { Achievement } from '../types';
import { Card } from '../components/ui';
import { cn } from '../lib/utils';

interface AchievementsResponse {
  level: number;
  xp: number;
  currentLevelXp: number;
  nextLevelXp: number;
  unlockedCount: number;
  totalCount: number;
  achievements: Achievement[];
}

function iconFor(name: string, className: string) {
  switch (name) {
    case 'flame': return <Flame className={className} />;
    case 'crown': return <Crown className={className} />;
    case 'target': return <Target className={className} />;
    case 'trophy': return <Trophy className={className} />;
    case 'award': return <Award className={className} />;
    case 'zap': return <Zap className={className} />;
    case 'check-circle': return <CheckCircle2 className={className} />;
    default: return <Sparkles className={className} />;
  }
}

export function AchievementsPage() {
  const [data, setData] = useState<AchievementsResponse | null>(null);

  useEffect(() => {
    api<AchievementsResponse>('/api/achievements')
      .then(setData)
      .catch(() => {});
  }, []);

  const pct = data
    ? Math.min(100, Math.round((data.currentLevelXp / Math.max(1, data.nextLevelXp)) * 100))
    : 0;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-400">
          Real Progress Milestones
        </p>
        <h1 className="font-display mt-1 text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
          Achievements
        </h1>
      </div>

      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Current Rank</p>
          <p className="font-display mt-1 text-3xl font-bold text-slate-900 dark:text-white">
            Level {data?.level || 1} <span className="text-base text-cyan-500">• {data?.xp || 0} XP</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {data?.unlockedCount || 0} of {data?.totalCount || 0} badges unlocked from real activity
          </p>
        </div>
        <div className="w-full max-w-xs">
          <div className="mb-1 flex justify-between text-xs text-slate-500">
            <span>Progress to Level {(data?.level || 1) + 1}</span>
            <span>{pct}%</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.7 }}
              className="h-full rounded-full bg-gradient-to-r from-amber-400 via-cyan-400 to-indigo-500"
            />
          </div>
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(data?.achievements || []).map((a) => (
          <Card
            key={a.code}
            className={cn(
              'flex flex-col gap-3',
              !a.unlocked && 'opacity-60'
            )}
          >
            <div className="flex items-start justify-between">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-2xl"
                style={{
                  backgroundColor: a.unlocked ? `${a.color}22` : 'rgba(148,163,184,0.12)',
                  color: a.unlocked ? a.color : '#64748B',
                }}
              >
                {a.unlocked ? iconFor(a.icon, 'h-6 w-6') : <Lock className="h-5 w-5" />}
              </div>
              <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                +{a.xp} XP
              </span>
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{a.title}</h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{a.description}</p>
            </div>
            {a.unlocked && a.unlockedAt && (
              <p className="mt-auto text-[10px] font-medium text-emerald-500">
                Unlocked {new Date(a.unlockedAt).toLocaleDateString()}
              </p>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
