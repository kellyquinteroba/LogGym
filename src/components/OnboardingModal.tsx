import React, { useState, useEffect } from 'react';
import {
  Dumbbell,
  Activity,
  TrendingUp,
  Cloud,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  X,
  ShieldCheck,
  Check,
} from 'lucide-react';
import { markOnboardingSeen } from '../utils/storageManager';

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onFinishToStorage?: () => void;
}

interface OnboardingStep {
  title: string;
  subtitle: string;
  description: string;
  highlights: string[];
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}

const STEPS: OnboardingStep[] = [
  {
    title: 'Bienvenido a LogGym',
    subtitle: 'Tu diario personal de gimnasio',
    description:
      'Registra cada serie de fuerza y sesión de cardio de forma ágil, clara y privada. Funciona directamente en tu teléfono incluso cuando el gimnasio no tiene buena señal.',
    highlights: [
      'Cero registros obligatorios ni contraseñas en servidores externos.',
      'Tus rutinas, marcas y datos siempre permanecen bajo tu control.',
      'Puedes reabrir esta guía cuando quieras tocando el botón «?» arriba.',
    ],
    icon: Sparkles,
    accentClass: 'bg-teal-600 dark:bg-cyan-500 text-white',
  },
  {
    title: 'Registra tu fuerza sin perder ritmo',
    subtitle: 'Plan Semanal y Registro Rápido',
    description:
      'Organiza tus días por grupo muscular y anota peso, repeticiones, esfuerzo (RPE) o estilos avanzados como Drop set, Biserie y Top set en segundos.',
    highlights: [
      'Carga automática de tu rutina del día en la pantalla Inicio.',
      'Cronómetro de descanso que arranca al guardar tu serie (máximo 3 min).',
      'Edita, duplica o exporta tu historial a Excel (.xlsx) cuando lo necesites.',
    ],
    icon: Dumbbell,
    accentClass: 'bg-sky-600 dark:bg-sky-500 text-white',
  },
  {
    title: 'Controla tu cardio y running',
    subtitle: 'Cinta, calle o pista sin tecnicismos',
    description:
      'Anota caminatas activas, trote suave, intervalos o ritmo tempo eligiendo el nivel según la «prueba del habla» para no complicarte con cálculos.',
    highlights: [
      'Cálculo instantáneo de ritmo (min/km) a partir de distancia o velocidad.',
      'Historial de sesiones separado para no mezclar con tus series de pesas.',
      'Resumen de kilómetros, sesiones y mejor ritmo integrado en Progreso.',
    ],
    icon: Activity,
    accentClass: 'bg-emerald-600 dark:bg-emerald-500 text-white',
  },
  {
    title: 'Mide tu progreso real',
    subtitle: 'Gráficos, 1RM y comparativas',
    description:
      'Visualiza cómo evolucionan tu tonelaje, cargas máximas, 1RM estimado y descansos filtrando por 30 días, 90 días, 6 meses, 1 año o todo tu historial.',
    highlights: [
      'Rangos contados hasta tu último día entrenado (nunca salen vacíos si descansas).',
      'Comparativa entre periodos recientes y anteriores con % de cambio.',
      'Compara dos ejercicios cara a cara en el mismo gráfico.',
    ],
    icon: TrendingUp,
    accentClass: 'bg-amber-600 dark:bg-amber-500 text-white',
  },
  {
    title: 'Tu cuenta y tu nube personal',
    subtitle: 'Modelo privado: cada quien con su nube',
    description:
      'Puedes guardar todo solo en tu teléfono o conectarlo con tu propia cuenta de Google Drive. Tú eres el único dueño de tu carpeta «LogGym» y tu archivo «LogGym_Datos.json».',
    highlights: [
      'Permiso limitado (drive.file): la app solo ve los archivos que ella crea.',
      'Por seguridad de Google, la sesión expira tras ~1 hora y se reconecta en 1 toque.',
      'Si prefieres respaldo manual o OneDrive, exporta e importa tu .json al instante.',
    ],
    icon: Cloud,
    accentClass: 'bg-indigo-600 dark:bg-indigo-500 text-white',
  },
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  onClose,
  onFinishToStorage,
}) => {
  const [currentStep, setCurrentStep] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setCurrentStep(0);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const step = STEPS[currentStep];
  const Icon = step.icon;
  const isFirst = currentStep === 0;
  const isLast = currentStep === STEPS.length - 1;

  const handleFinish = (openStorage: boolean) => {
    markOnboardingSeen();
    onClose();
    if (openStorage && onFinishToStorage) {
      onFinishToStorage();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col max-h-[90dvh] overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            Guía rápida · Paso {currentStep + 1} de {STEPS.length}
          </div>
          <button
            type="button"
            onClick={() => handleFinish(false)}
            className="min-h-[40px] px-2.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1"
            aria-label="Cerrar guía de bienvenida"
          >
            <span>Omitir</span>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Progress Strip */}
        <div className="px-4 sm:px-6 pt-3 flex items-center gap-1.5 shrink-0">
          {STEPS.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              onClick={() => setCurrentStep(idx)}
              aria-label={`Ir al paso ${idx + 1}: ${s.title}`}
              className={`h-1.5 flex-1 rounded-full transition-all ${
                idx === currentStep
                  ? 'bg-teal-600 dark:bg-cyan-400'
                  : idx < currentStep
                  ? 'bg-teal-300 dark:bg-cyan-800'
                  : 'bg-slate-200 dark:bg-slate-800'
              }`}
            />
          ))}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 min-h-0 space-y-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-md ${step.accentClass}`}
            >
              <Icon className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-teal-700 dark:text-cyan-400">
                {step.subtitle}
              </p>
              <h2
                id="onboarding-title"
                className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white leading-snug tracking-tight"
              >
                {step.title}
              </h2>
            </div>
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {step.description}
          </p>

          <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
            {step.highlights.map((item, idx) => (
              <div key={idx} className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                <Check className="w-4 h-4 text-teal-600 dark:text-cyan-400 shrink-0 mt-0.5" />
                <span className="min-w-0 break-words">{item}</span>
              </div>
            ))}
          </div>

          {isLast && (
            <div className="p-3 rounded-xl bg-teal-50/80 dark:bg-cyan-950/30 border border-teal-200/80 dark:border-cyan-800/60 flex items-start gap-2.5 text-xs text-teal-900 dark:text-cyan-200">
              <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-cyan-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                Cero servidores intermedios: nadie más tiene acceso a tus entrenamientos ni a tu cuenta personal.
              </span>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-900 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCurrentStep((prev) => Math.max(0, prev - 1))}
            disabled={isFirst}
            className="min-h-[44px] px-4 rounded-xl text-xs font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none transition-colors flex items-center gap-1"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Anterior</span>
          </button>

          {!isLast ? (
            <button
              type="button"
              onClick={() => setCurrentStep((prev) => Math.min(STEPS.length - 1, prev + 1))}
              className="flex-1 min-h-[44px] px-4 rounded-xl text-xs font-bold bg-teal-600 dark:bg-cyan-500 text-white hover:bg-teal-700 dark:hover:bg-cyan-400 transition-colors shadow-sm flex items-center justify-center gap-1"
            >
              <span>Siguiente</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleFinish(true)}
              className="flex-1 min-h-[44px] px-4 rounded-xl text-xs font-bold bg-teal-600 dark:bg-cyan-500 text-white hover:bg-teal-700 dark:hover:bg-cyan-400 transition-colors shadow-sm flex items-center justify-center gap-1.5"
            >
              <span>{onFinishToStorage ? 'Configurar almacenamiento' : '¡Empezar a entrenar!'}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
