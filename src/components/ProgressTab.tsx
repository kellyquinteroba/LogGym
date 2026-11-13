import React, { useState, useMemo, useEffect } from 'react';
import { WorkoutSet, Exercise, CardioWorkout } from '../types';
import {
  calculateTotalVolume,
  calculatePeakLoad,
  countUniqueSessions,
  calculateEstimated1RM,
  calculateSetVolume,
  formatDisplayDate,
  sortExercisesAlphabetically,
} from '../utils/calculations';
import { formatPace, formatCardioDuration } from '../utils/cardioCalculations';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Sparkles,
  Activity,
  GitCompare,
  CalendarRange,
} from 'lucide-react';

interface ProgressTabProps {
  sets: WorkoutSet[];
  exercises: Exercise[];
  cardioWorkouts?: CardioWorkout[];
  onLoadSampleData: () => void;
}

type ChartView = 'volume' | 'max_load' | 'sessions' | 'rest';
type PeriodFilter = '30d' | '90d' | '6m' | '1y' | 'all';

const PERIOD_OPTIONS: { id: PeriodFilter; label: string; days: number | null; compareLabel: string }[] = [
  { id: '30d', label: '30 días', days: 30, compareLabel: '30 días' },
  { id: '90d', label: '90 días', days: 90, compareLabel: '90 días' },
  { id: '6m', label: '6 meses', days: 180, compareLabel: '6 meses' },
  { id: '1y', label: '1 año', days: 365, compareLabel: '1 año' },
  { id: 'all', label: 'Todo', days: null, compareLabel: '30 días' },
];

function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = Date.UTC(y || 2026, (m || 1) - 1, d || 1);
  const target = new Date(utc + deltaDays * 86400000);
  return target.toISOString().slice(0, 10);
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0].slice(2)}`;
}

interface PeriodMetrics {
  volume: number;
  peakLoad: number;
  sessions: number;
  bestE1RM: number;
}

function computeMetrics(subset: WorkoutSet[]): PeriodMetrics {
  if (subset.length === 0) {
    return { volume: 0, peakLoad: 0, sessions: 0, bestE1RM: 0 };
  }
  let bestE1RM = 0;
  subset.forEach((s) => {
    const e1 = calculateEstimated1RM(s.weightKg, s.reps);
    if (e1 > bestE1RM) bestE1RM = e1;
  });
  return {
    volume: calculateTotalVolume(subset),
    peakLoad: calculatePeakLoad(subset),
    sessions: countUniqueSessions(subset),
    bestE1RM: Math.round(bestE1RM * 10) / 10,
  };
}

function calcPercentChange(current: number, previous: number): {
  pct: number | null;
  direction: 'up' | 'down' | 'flat' | 'new';
  label: string;
} {
  if (previous <= 0 && current <= 0) {
    return { pct: 0, direction: 'flat', label: '0%' };
  }
  if (previous <= 0 && current > 0) {
    return { pct: null, direction: 'new', label: 'Nuevo' };
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct > 0) return { pct, direction: 'up', label: `+${pct}%` };
  if (pct < 0) return { pct, direction: 'down', label: `${pct}%` };
  return { pct: 0, direction: 'flat', label: '0%' };
}

export const ProgressTab: React.FC<ProgressTabProps> = ({
  sets,
  exercises,
  cardioWorkouts = [],
  onLoadSampleData,
}) => {
  const [chartView, setChartView] = useState<ChartView>('volume');
  const [period, setPeriod] = useState<PeriodFilter>('90d');
  const [selectedExerciseFilter, setSelectedExerciseFilter] = useState<string>('all');
  const [compareExA, setCompareExA] = useState<string>('');
  const [compareExB, setCompareExB] = useState<string>('');

  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const update = () => setIsDark(document.documentElement.classList.contains('dark'));
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const sortedExercises = useMemo(() => {
    return sortExercisesAlphabetically(exercises);
  }, [exercises]);

  // Smart defaults for Exercise Comparison (pick top 2 most-logged exercises)
  useEffect(() => {
    if (sortedExercises.length === 0) return;

    const counts: Record<string, number> = {};
    sets.forEach((s) => {
      counts[s.exerciseId] = (counts[s.exerciseId] || 0) + 1;
    });
    const rankedIds = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);

    const firstDefault = rankedIds[0] || sortedExercises[0]?.id || '';
    const secondDefault =
      rankedIds[1] ||
      sortedExercises.find((e) => e.id !== firstDefault)?.id ||
      firstDefault;

    if (!compareExA || !sortedExercises.some((e) => e.id === compareExA)) {
      setCompareExA(firstDefault);
    }
    if (!compareExB || !sortedExercises.some((e) => e.id === compareExB)) {
      setCompareExB(secondDefault);
    }
  }, [sets, sortedExercises, compareExA, compareExB]);

  // Anchor range to the user's LAST recorded day (never today, so resting days never show empty charts)
  const { anchorStrengthDate, anchorCardioDate, periodBounds } = useMemo(() => {
    const strengthDates = sets.map((s) => s.date).filter(Boolean).sort();
    const cardioDates = cardioWorkouts.map((c) => c.date).filter(Boolean).sort();

    const maxStrength = strengthDates[strengthDates.length - 1] || null;
    const maxCardio = cardioDates[cardioDates.length - 1] || null;
    const activePeriodObj = PERIOD_OPTIONS.find((p) => p.id === period) || PERIOD_OPTIONS[1];

    const buildBounds = (anchor: string | null) => {
      if (!anchor || activePeriodObj.days === null) {
        return { start: null, end: anchor };
      }
      return {
        start: addDaysIso(anchor, -(activePeriodObj.days - 1)),
        end: anchor,
      };
    };

    const strengthBounds = buildBounds(maxStrength || maxCardio);
    const cardioAnchor = maxStrength && maxCardio
      ? maxCardio >= (strengthBounds.start || '') ? maxStrength : maxCardio
      : maxCardio || maxStrength;

    return {
      anchorStrengthDate: maxStrength,
      anchorCardioDate: cardioAnchor,
      periodBounds: {
        strength: strengthBounds,
        cardio: buildBounds(cardioAnchor),
      },
    };
  }, [sets, cardioWorkouts, period]);

  // Sets within selected period
  const periodSets = useMemo(() => {
    const { start, end } = periodBounds.strength;
    if (!start || !end) return sets;
    return sets.filter((s) => s.date >= start && s.date <= end);
  }, [sets, periodBounds.strength]);

  // Cardio workouts within selected period
  const periodCardio = useMemo(() => {
    const { start, end } = periodBounds.cardio;
    if (!start || !end) return cardioWorkouts;
    return cardioWorkouts.filter((c) => c.date >= start && c.date <= end);
  }, [cardioWorkouts, periodBounds.cardio]);

  // KPI metrics for selected period
  const totalTonnage = useMemo(() => calculateTotalVolume(periodSets), [periodSets]);
  const peakLoad = useMemo(() => calculatePeakLoad(periodSets), [periodSets]);
  const totalSessions = useMemo(() => countUniqueSessions(periodSets), [periodSets]);
  const totalSetsCount = periodSets.length;

  // Target sets after applying exercise filter
  const targetSets = useMemo(() => {
    if (selectedExerciseFilter === 'all') return periodSets;
    return periodSets.filter((s) => s.exerciseId === selectedExerciseFilter);
  }, [periodSets, selectedExerciseFilter]);

  // Period Comparison: Last N days vs Previous N days (defaults to 30d vs prior 30d when "Todo" is active)
  const periodComparison = useMemo(() => {
    const anchor = anchorStrengthDate;
    if (!anchor) return null;

    const activePeriodObj = PERIOD_OPTIONS.find((p) => p.id === period) || PERIOD_OPTIONS[1];
    const windowDays = activePeriodObj.days ?? 30;

    const currentStart = addDaysIso(anchor, -(windowDays - 1));
    const currentEnd = anchor;
    const prevEnd = addDaysIso(currentStart, -1);
    const prevStart = addDaysIso(prevEnd, -(windowDays - 1));

    const scopedSets =
      selectedExerciseFilter === 'all'
        ? sets
        : sets.filter((s) => s.exerciseId === selectedExerciseFilter);

    const currentSubset = scopedSets.filter((s) => s.date >= currentStart && s.date <= currentEnd);
    const prevSubset = scopedSets.filter((s) => s.date >= prevStart && s.date <= prevEnd);

    const curr = computeMetrics(currentSubset);
    const prev = computeMetrics(prevSubset);

    return {
      windowLabel: activePeriodObj.compareLabel,
      currentRange: `${formatShortDate(currentStart)} – ${formatShortDate(currentEnd)}`,
      prevRange: `${formatShortDate(prevStart)} – ${formatShortDate(prevEnd)}`,
      hasPreviousData: prevSubset.length > 0,
      curr,
      prev,
      changes: {
        volume: calcPercentChange(curr.volume, prev.volume),
        peakLoad: calcPercentChange(curr.peakLoad, prev.peakLoad),
        sessions: calcPercentChange(curr.sessions, prev.sessions),
        bestE1RM: calcPercentChange(curr.bestE1RM, prev.bestE1RM),
      },
    };
  }, [sets, anchorStrengthDate, period, selectedExerciseFilter]);

  // Main Progression Chart Data
  const chartData = useMemo(() => {
    if (targetSets.length === 0) return [];

    const grouped: {
      [date: string]: {
        date: string;
        displayDate: string;
        fullDate: string;
        volumen: number;
        maxCarga: number;
        series: number;
        avgRest: number;
        restTotal: number;
        e1RM: number;
      };
    } = {};

    targetSets.forEach((s) => {
      const d = s.date;
      if (!d) return;

      if (!grouped[d]) {
        grouped[d] = {
          date: d,
          displayDate: '',
          fullDate: formatDisplayDate(d),
          volumen: 0,
          maxCarga: 0,
          series: 0,
          avgRest: 0,
          restTotal: 0,
          e1RM: 0,
        };
      }
      const vol = calculateSetVolume(s);
      grouped[d].volumen += vol;
      grouped[d].series += 1;
      grouped[d].restTotal += s.restSeconds || 0;
      if (s.weightKg > grouped[d].maxCarga) {
        grouped[d].maxCarga = s.weightKg;
      }
      const calc1RM = calculateEstimated1RM(s.weightKg, s.reps);
      if (calc1RM > grouped[d].e1RM) {
        grouped[d].e1RM = calc1RM;
      }
    });

    const sortedDates = Object.keys(grouped).sort((a, b) => a.localeCompare(b));
    const years = new Set(sortedDates.map((d) => d.slice(0, 4)));
    const spansMultipleYears = years.size > 1;

    return sortedDates.map((d) => {
      const item = grouped[d];
      const parts = d.split('-');
      const displayDate =
        spansMultipleYears && parts.length === 3
          ? `${parts[2]}/${parts[1]}/${parts[0].slice(2)}`
          : parts.length === 3
          ? `${parts[2]}/${parts[1]}`
          : d;

      return {
        ...item,
        displayDate,
        volumen: Math.round(item.volumen * 10) / 10,
        avgRest: item.series > 0 ? Math.round(item.restTotal / item.series) : 0,
      };
    });
  }, [targetSets]);

  // Exercise-vs-Exercise Comparison Chart & Summary
  const exerciseComparison = useMemo(() => {
    if (!compareExA || !compareExB) return null;

    const exAObj = exercises.find((e) => e.id === compareExA);
    const exBObj = exercises.find((e) => e.id === compareExB);
    const nameA = exAObj?.name || 'Ejercicio A';
    const nameB = exBObj?.name || 'Ejercicio B';

    const setsA = periodSets.filter((s) => s.exerciseId === compareExA);
    const setsB = periodSets.filter((s) => s.exerciseId === compareExB);

    const byDate: Record<string, { date: string; maxA?: number; maxB?: number }> = {};

    setsA.forEach((s) => {
      if (!byDate[s.date]) byDate[s.date] = { date: s.date };
      byDate[s.date].maxA = Math.max(byDate[s.date].maxA || 0, s.weightKg);
    });

    setsB.forEach((s) => {
      if (!byDate[s.date]) byDate[s.date] = { date: s.date };
      byDate[s.date].maxB = Math.max(byDate[s.date].maxB || 0, s.weightKg);
    });

    const sortedDates = Object.keys(byDate).sort((a, b) => a.localeCompare(b));
    const years = new Set(sortedDates.map((d) => d.slice(0, 4)));
    const spansYears = years.size > 1;

    const data = sortedDates.map((d) => {
      const parts = d.split('-');
      const displayDate =
        spansYears && parts.length === 3
          ? `${parts[2]}/${parts[1]}/${parts[0].slice(2)}`
          : parts.length === 3
          ? `${parts[2]}/${parts[1]}`
          : d;
      return {
        date: d,
        displayDate,
        fullDate: formatDisplayDate(d),
        maxA: byDate[d].maxA ?? null,
        maxB: byDate[d].maxB ?? null,
      };
    });

    const summarize = (subset: WorkoutSet[]) => {
      const m = computeMetrics(subset);
      return {
        ...m,
        setsCount: subset.length,
      };
    };

    return {
      nameA,
      nameB,
      data,
      summaryA: summarize(setsA),
      summaryB: summarize(setsB),
    };
  }, [periodSets, exercises, compareExA, compareExB]);

  // Cardio Summary within the same period
  const cardioSummary = useMemo(() => {
    if (periodCardio.length === 0) {
      return {
        sessions: 0,
        totalKm: 0,
        totalDurationSeconds: 0,
        bestPaceFormatted: '--:-- min/km',
      };
    }

    let totalKm = 0;
    let totalDurationSeconds = 0;
    let fastestPaceSec = Infinity;

    periodCardio.forEach((c) => {
      totalKm += c.distanceKm || 0;
      totalDurationSeconds += c.totalDurationSeconds || 0;
      if (c.paceSecondsPerKm > 0 && c.paceSecondsPerKm < fastestPaceSec) {
        fastestPaceSec = c.paceSecondsPerKm;
      }
    });

    return {
      sessions: periodCardio.length,
      totalKm: Math.round(totalKm * 100) / 100,
      totalDurationSeconds,
      bestPaceFormatted:
        fastestPaceSec < Infinity ? formatPace(fastestPaceSec) : '--:-- min/km',
    };
  }, [periodCardio]);

  // Best records per exercise (within selected period)
  const bestRecords = useMemo(() => {
    const map: {
      [exerciseId: string]: {
        exerciseName: string;
        maxWeight: number;
        bestSetReps: number;
        bestEstimated1RM: number;
        totalVolume: number;
      };
    } = {};

    periodSets.forEach((s) => {
      if (!map[s.exerciseId]) {
        map[s.exerciseId] = {
          exerciseName: s.exerciseName,
          maxWeight: s.weightKg,
          bestSetReps: s.reps,
          bestEstimated1RM: calculateEstimated1RM(s.weightKg, s.reps),
          totalVolume: s.weightKg * s.reps,
        };
      } else {
        map[s.exerciseId].totalVolume += s.weightKg * s.reps;
        const currentE1RM = calculateEstimated1RM(s.weightKg, s.reps);
        if (currentE1RM > map[s.exerciseId].bestEstimated1RM) {
          map[s.exerciseId].bestEstimated1RM = currentE1RM;
          map[s.exerciseId].maxWeight = s.weightKg;
          map[s.exerciseId].bestSetReps = s.reps;
        } else if (s.weightKg > map[s.exerciseId].maxWeight) {
          map[s.exerciseId].maxWeight = s.weightKg;
        }
      }
    });

    return Object.values(map).sort((a, b) => b.maxWeight - a.maxWeight);
  }, [periodSets]);

  const activeRangeText = useMemo(() => {
    if (period === 'all') return 'Todo el historial registrado';
    const { start, end } = periodBounds.strength;
    if (!start || !end) return 'Sin entrenamientos registrados aún';
    return `${formatShortDate(start)} – ${formatShortDate(end)} (hasta tu último registro)`;
  }, [period, periodBounds.strength]);

  return (
    <div className="pb-24 animate-in fade-in duration-300">
      {/* Header */}
      <div className="pt-1 pb-3">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
          Progreso
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
          <CalendarRange className="w-3.5 h-3.5 text-teal-600 dark:text-cyan-400 shrink-0" />
          <span className="truncate">{activeRangeText}</span>
        </p>
      </div>

      {/* Period Filter Segmented Bar */}
      <div
        className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl overflow-x-auto text-xs font-semibold text-slate-600 dark:text-slate-400 mb-4"
        role="group"
        aria-label="Filtrar por periodo"
      >
        {PERIOD_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setPeriod(opt.id)}
            className={`flex-1 min-h-[38px] py-1.5 px-2.5 rounded-lg transition-all whitespace-nowrap shrink-0 ${
              period === opt.id
                ? 'bg-white dark:bg-slate-700 text-teal-700 dark:text-cyan-300 shadow-xs font-bold'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-100 dark:border-slate-800/80 shadow-xs transition-colors">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            Tonelaje del periodo
          </p>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight tabular-nums">
            {totalTonnage.toLocaleString()} kg
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 tabular-nums">
            {totalSetsCount} series registradas
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-100 dark:border-slate-800/80 shadow-xs transition-colors">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            Carga pico
          </p>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight tabular-nums">
            {peakLoad} kg
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
            {peakLoad > 0 ? 'Mayor peso en el periodo' : 'Sin registros'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-100 dark:border-slate-800/80 shadow-xs transition-colors">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            Sesiones de fuerza
          </p>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight tabular-nums">
            {totalSessions}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
            Días entrenados en el rango
          </p>
        </div>
      </div>

      {/* Period Comparison Section */}
      {periodComparison && (
        <div className="mt-5 bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-100 dark:border-slate-800/80 shadow-xs space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Comparativa entre periodos
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Últimos {periodComparison.windowLabel} vs. {periodComparison.windowLabel} anteriores
            </span>
          </div>

          <div className="text-[11px] text-slate-400 dark:text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
            <span>Actual: {periodComparison.currentRange}</span>
            <span>·</span>
            <span>Anterior: {periodComparison.prevRange}</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                {
                  key: 'volume',
                  title: 'Volumen',
                  curr: `${periodComparison.curr.volume.toLocaleString()} kg`,
                  prev: `${periodComparison.prev.volume.toLocaleString()} kg`,
                  change: periodComparison.changes.volume,
                },
                {
                  key: 'peakLoad',
                  title: 'Carga máxima',
                  curr: `${periodComparison.curr.peakLoad} kg`,
                  prev: `${periodComparison.prev.peakLoad} kg`,
                  change: periodComparison.changes.peakLoad,
                },
                {
                  key: 'sessions',
                  title: 'Sesiones',
                  curr: `${periodComparison.curr.sessions}`,
                  prev: `${periodComparison.prev.sessions}`,
                  change: periodComparison.changes.sessions,
                },
                {
                  key: 'bestE1RM',
                  title: 'Mejor 1RM est.',
                  curr: `${periodComparison.curr.bestE1RM} kg`,
                  prev: `${periodComparison.prev.bestE1RM} kg`,
                  change: periodComparison.changes.bestE1RM,
                },
              ] as const
            ).map((item) => {
              const isUp = item.change.direction === 'up' || item.change.direction === 'new';
              const isDown = item.change.direction === 'down';
              return (
                <div
                  key={item.key}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60"
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {item.title}
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 text-[11px] font-bold tabular-nums ${
                        isUp
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : isDown
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isUp ? (
                        <TrendingUp className="w-3 h-3 shrink-0" />
                      ) : isDown ? (
                        <TrendingDown className="w-3 h-3 shrink-0" />
                      ) : (
                        <Minus className="w-3 h-3 shrink-0" />
                      )}
                      <span>{item.change.label}</span>
                    </span>
                  </div>
                  <p className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {item.curr}
                  </p>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums mt-0.5">
                    Previo: {item.prev}
                  </p>
                </div>
              );
            })}
          </div>

          {!periodComparison.hasPreviousData && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Aún no hay series en los {periodComparison.windowLabel} previos para contrastar; sigue registrando para ver la tendencia porcentual.
            </p>
          )}
        </div>
      )}

      {/* Main Progression Chart Section */}
      <div className="mt-6">
        <div className="flex items-center gap-1.5 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl overflow-x-auto text-xs font-semibold text-slate-600 dark:text-slate-400 mb-3">
          <button
            type="button"
            onClick={() => setChartView('volume')}
            className={`flex-1 min-h-[38px] py-1.5 px-3 rounded-lg transition-all whitespace-nowrap ${
              chartView === 'volume'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Volumen total
          </button>
          <button
            type="button"
            onClick={() => setChartView('max_load')}
            className={`flex-1 min-h-[38px] py-1.5 px-3 rounded-lg transition-all whitespace-nowrap ${
              chartView === 'max_load'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Cargas máximas
          </button>
          <button
            type="button"
            onClick={() => setChartView('sessions')}
            className={`flex-1 min-h-[38px] py-1.5 px-3 rounded-lg transition-all whitespace-nowrap ${
              chartView === 'sessions'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Sesiones
          </button>
          <button
            type="button"
            onClick={() => setChartView('rest')}
            className={`flex-1 min-h-[38px] py-1.5 px-3 rounded-lg transition-all whitespace-nowrap ${
              chartView === 'rest'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Descansos
          </button>
        </div>

        {/* Exercise filter for chart */}
        <div className="mb-3 flex items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">
            Filtrar gráfico:
          </span>
          <select
            value={selectedExerciseFilter}
            onChange={(e) => setSelectedExerciseFilter(e.target.value)}
            className="w-full min-w-0 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs rounded-lg px-2.5 py-2 border border-slate-200 dark:border-slate-700 focus:ring-1 focus:ring-[#0e7490] dark:focus:ring-cyan-500 focus:outline-none font-medium"
          >
            <option value="all">Todos los ejercicios combinados</option>
            {sortedExercises.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name}
              </option>
            ))}
          </select>
        </div>

        {/* Visual Chart Card */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-100 dark:border-slate-800/80 shadow-xs transition-colors">
          {chartData.length === 0 ? (
            <div className="py-12 text-center">
              <TrendingUp className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mb-3">
                No hay datos en este periodo o ejercicio para trazar la gráfica.
              </p>
              {sets.length === 0 && (
                <button
                  type="button"
                  onClick={onLoadSampleData}
                  className="inline-flex items-center gap-1.5 text-xs bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold px-3 py-2 rounded-lg transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" /> Cargar datos de prueba
                </button>
              )}
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartView === 'volume' ? (
                  <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorVol" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0e7490" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#0e7490" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={isDark ? '#334155' : '#f1f5f9'}
                    />
                    <XAxis
                      dataKey="displayDate"
                      tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val: number) => [`${val.toLocaleString()} kg`, 'Volumen']}
                      labelFormatter={(label, payload) => {
                        const item = payload?.[0]?.payload;
                        return `Fecha: ${item?.fullDate || label}`;
                      }}
                      contentStyle={{
                        borderRadius: 12,
                        border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
                        backgroundColor: isDark ? '#0f172a' : '#ffffff',
                        color: isDark ? '#f8fafc' : '#0f172a',
                        fontSize: 12,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="volumen"
                      stroke="#0e7490"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#colorVol)"
                    />
                  </AreaChart>
                ) : chartView === 'max_load' ? (
                  <LineChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={isDark ? '#334155' : '#f1f5f9'}
                    />
                    <XAxis
                      dataKey="displayDate"
                      tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val: number, name: string) => [
                        `${val} kg`,
                        name === 'e1RM' ? '1RM Estimado' : 'Carga Real',
                      ]}
                      labelFormatter={(label, payload) => {
                        const item = payload?.[0]?.payload;
                        return `Fecha: ${item?.fullDate || label}`;
                      }}
                      contentStyle={{
                        borderRadius: 12,
                        border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
                        backgroundColor: isDark ? '#0f172a' : '#ffffff',
                        color: isDark ? '#f8fafc' : '#0f172a',
                        fontSize: 12,
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="maxCarga"
                      name="Carga máxima"
                      stroke="#0e7490"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#0e7490' }}
                    />
                    <Line
                      type="monotone"
                      dataKey="e1RM"
                      name="1RM"
                      stroke="#059669"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 3, fill: '#059669' }}
                    />
                  </LineChart>
                ) : chartView === 'sessions' ? (
                  <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={isDark ? '#334155' : '#f1f5f9'}
                    />
                    <XAxis
                      dataKey="displayDate"
                      tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val: number) => [`${val} series`, 'Series totales']}
                      labelFormatter={(label, payload) => {
                        const item = payload?.[0]?.payload;
                        return `Fecha: ${item?.fullDate || label}`;
                      }}
                      contentStyle={{
                        borderRadius: 12,
                        border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
                        backgroundColor: isDark ? '#0f172a' : '#ffffff',
                        color: isDark ? '#f8fafc' : '#0f172a',
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="series" fill="#0e7490" radius={[6, 6, 0, 0]} />
                  </BarChart>
                ) : (
                  <LineChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={isDark ? '#334155' : '#f1f5f9'}
                    />
                    <XAxis
                      dataKey="displayDate"
                      tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val: number) => [`${val} seg`, 'Descanso medio']}
                      labelFormatter={(label, payload) => {
                        const item = payload?.[0]?.payload;
                        return `Fecha: ${item?.fullDate || label}`;
                      }}
                      contentStyle={{
                        borderRadius: 12,
                        border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
                        backgroundColor: isDark ? '#0f172a' : '#ffffff',
                        color: isDark ? '#f8fafc' : '#0f172a',
                        fontSize: 12,
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="avgRest"
                      name="Descanso medio (s)"
                      stroke="#d97706"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#d97706' }}
                    />
                  </LineChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Exercise vs Exercise Comparison */}
      <div className="mt-7 bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-100 dark:border-slate-800/80 shadow-xs space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitCompare className="w-4 h-4 text-teal-600 dark:text-cyan-400 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Comparativa entre ejercicios
            </h2>
          </div>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">Carga máx. (kg)</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-teal-700 dark:text-cyan-400 block">
              Ejercicio A
            </label>
            <select
              value={compareExA}
              onChange={(e) => setCompareExA(e.target.value)}
              className="w-full min-w-0 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs rounded-lg px-2.5 py-2 border border-slate-200 dark:border-slate-700 focus:ring-1 focus:ring-teal-500 focus:outline-none font-medium"
            >
              {sortedExercises.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 block">
              Ejercicio B
            </label>
            <select
              value={compareExB}
              onChange={(e) => setCompareExB(e.target.value)}
              className="w-full min-w-0 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs rounded-lg px-2.5 py-2 border border-slate-200 dark:border-slate-700 focus:ring-1 focus:ring-amber-500 focus:outline-none font-medium"
            >
              {sortedExercises.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {exerciseComparison && exerciseComparison.data.length > 0 ? (
          <>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={exerciseComparison.data}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? '#334155' : '#f1f5f9'}
                  />
                  <XAxis
                    dataKey="displayDate"
                    tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: number, name: string) => [`${val} kg`, name]}
                    labelFormatter={(label, payload) => {
                      const item = payload?.[0]?.payload;
                      return `Fecha: ${item?.fullDate || label}`;
                    }}
                    contentStyle={{
                      borderRadius: 12,
                      border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      color: isDark ? '#f8fafc' : '#0f172a',
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line
                    type="monotone"
                    dataKey="maxA"
                    name={exerciseComparison.nameA}
                    stroke="#0e7490"
                    strokeWidth={2.5}
                    connectNulls
                    dot={{ r: 3.5, fill: '#0e7490' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="maxB"
                    name={exerciseComparison.nameB}
                    stroke="#d97706"
                    strokeWidth={2.5}
                    connectNulls
                    dot={{ r: 3.5, fill: '#d97706' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Side-by-side summary */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="p-3 rounded-xl bg-teal-50/60 dark:bg-cyan-950/30 border border-teal-200/70 dark:border-cyan-800/50 space-y-1 min-w-0">
                <p className="text-xs font-bold text-teal-800 dark:text-cyan-300 truncate">
                  {exerciseComparison.nameA}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                  Máx: <strong>{exerciseComparison.summaryA.peakLoad} kg</strong>
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                  1RM est: <strong>~{exerciseComparison.summaryA.bestE1RM} kg</strong>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {exerciseComparison.summaryA.volume.toLocaleString()} kg ·{' '}
                  {exerciseComparison.summaryA.setsCount} series
                </p>
              </div>

              <div className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 space-y-1 min-w-0">
                <p className="text-xs font-bold text-amber-800 dark:text-amber-300 truncate">
                  {exerciseComparison.nameB}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                  Máx: <strong>{exerciseComparison.summaryB.peakLoad} kg</strong>
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                  1RM est: <strong>~{exerciseComparison.summaryB.bestE1RM} kg</strong>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {exerciseComparison.summaryB.volume.toLocaleString()} kg ·{' '}
                  {exerciseComparison.summaryB.setsCount} series
                </p>
              </div>
            </div>
          </>
        ) : (
          <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Sin series en este periodo para los ejercicios seleccionados.
          </div>
        )}
      </div>

      {/* Cardio Summary for the Same Period */}
      <div className="mt-6 bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-100 dark:border-slate-800/80 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Resumen de cardio del periodo
            </h2>
          </div>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            {PERIOD_OPTIONS.find((p) => p.id === period)?.label}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Sesiones</p>
            <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
              {cardioSummary.sessions}
            </p>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
              {cardioSummary.totalDurationSeconds > 0
                ? formatCardioDuration(cardioSummary.totalDurationSeconds)
                : '0 min'}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Distancia</p>
            <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
              {cardioSummary.totalKm} km
            </p>
            <p className="text-[10px] text-slate-400 dark:text-slate-500">Acumulados</p>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Mejor ritmo</p>
            <p className="text-sm sm:text-base font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5 truncate">
              {cardioSummary.bestPaceFormatted.replace(' min/km', '')}
            </p>
            <p className="text-[10px] text-slate-400 dark:text-slate-500">min/km</p>
          </div>
        </div>
      </div>

      {/* Mejores marcas por ejercicio */}
      <div className="mt-7">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
            Mejores marcas por ejercicio
          </h2>
          <span className="text-xs text-slate-400 dark:text-slate-500 font-medium tabular-nums">
            {bestRecords.length} movimientos
          </span>
        </div>

        {bestRecords.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800/80 p-8 text-center shadow-xs transition-colors">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Sin cargas en este periodo
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Las mejores marcas y cálculos de 1RM aparecerán aquí conforme registres tus series.
            </p>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800/80 shadow-xs overflow-hidden transition-colors">
            <div className="grid grid-cols-3 bg-slate-50/80 dark:bg-slate-800/80 px-4 py-2.5 text-[11px] font-bold text-slate-600 dark:text-slate-400 tracking-wide border-b border-slate-100 dark:border-slate-800">
              <div>Ejercicio</div>
              <div className="text-center">Carga máx.</div>
              <div className="text-right">Mejor serie</div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {bestRecords.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-3 px-4 py-3 items-center hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="min-w-0 pr-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {item.exerciseName}
                    </p>
                    <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium tabular-nums">
                      1RM est: ~{item.bestEstimated1RM} kg
                    </p>
                  </div>

                  <div className="text-center">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {item.maxWeight} kg
                    </span>
                  </div>

                  <div className="text-right">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                      {item.maxWeight} kg × {item.bestSetReps}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
