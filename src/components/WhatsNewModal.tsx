import React from 'react';
import { CURRENT_APP_VERSION, markChangelogSeen } from '../utils/storageManager';
import {
  Sparkles,
  Cloud,
  TrendingUp,
  HelpCircle,
  ShieldCheck,
  X,
  ArrowRight,
} from 'lucide-react';

interface WhatsNewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenStorageSettings?: () => void;
  onOpenOnboarding?: () => void;
  onOpenProgress?: () => void;
}

export const WhatsNewModal: React.FC<WhatsNewModalProps> = ({
  isOpen,
  onClose,
  onOpenStorageSettings,
  onOpenOnboarding,
  onOpenProgress,
}) => {
  if (!isOpen) return null;

  const handleDismiss = () => {
    markChangelogSeen();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[88dvh] my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="relative px-5 pt-5 pb-4 bg-gradient-to-br from-teal-500/15 via-cyan-500/10 to-transparent dark:from-teal-900/40 dark:via-cyan-950/20 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-teal-600 to-cyan-500 text-white flex items-center justify-center shadow-md shrink-0">
                <Sparkles className="w-5 h-5 text-amber-200" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight truncate">
                  Novedades en LogGym · v{CURRENT_APP_VERSION}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  Nube más transparente, tutorial y progreso avanzado
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
              aria-label="Cerrar novedades"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable list of recent changes */}
        <div className="px-5 py-4 overflow-y-auto space-y-3.5 text-xs text-slate-600 dark:text-slate-300 flex-1 min-h-0">
          {/* Item 1: Real & Transparent Google Drive */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm mb-1.5">
              <Cloud className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>Google Drive real y verificable</span>
            </div>
            <ul className="space-y-1.5 pl-5 list-disc list-outside text-slate-600 dark:text-slate-300 leading-relaxed">
              <li>
                <strong>Sin errores ocultos:</strong> si la carpeta «LogGym» no se puede crear o verificar, la app te muestra el motivo real al instante.
              </li>
              <li>
                <strong>Botón «Ver carpeta en Drive ↗»:</strong> abre directamente tu carpeta real en Google Drive con un toque.
              </li>
              <li>
                <strong>Archivo único unificado:</strong> todo se guarda en <code className="font-mono font-semibold">LogGym_Datos.json</code> (compatible al restaurar respaldos anteriores).
              </li>
              <li>
                <strong>Cuenta recordada entre sesiones:</strong> reconoce tu nombre y foto al volver a abrir la app para reconectar en un toque cuando vence el permiso (~1h).
              </li>
            </ul>
          </div>

          {/* Item 2: Honest OneDrive & BYOC */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm mb-1.5">
              <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-cyan-400 shrink-0" />
              <span>Privacidad clara y OneDrive honesto</span>
            </div>
            <ul className="space-y-1.5 pl-5 list-disc list-outside text-slate-600 dark:text-slate-300 leading-relaxed">
              <li>
                <strong>Permiso limitado (drive.file):</strong> LogGym nunca puede leer ni tocar otros archivos de tu Drive.
              </li>
              <li>
                <strong>OneDrive transparente:</strong> eliminado el enlace simulado por correo; ahora se presenta claramente como respaldo manual en archivo <code className="font-mono">.json</code>.
              </li>
            </ul>
          </div>

          {/* Item 3: Progress Comparisons & Period Filters */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm mb-1.5">
              <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Progreso: periodos y comparativas</span>
            </div>
            <ul className="space-y-1.5 pl-5 list-disc list-outside text-slate-600 dark:text-slate-300 leading-relaxed">
              <li>
                <strong>Filtro por periodo:</strong> 30 días, 90 días, 6 meses, 1 año o todo, contado desde tu último entrenamiento registrado.
              </li>
              <li>
                <strong>Comparativa entre periodos:</strong> volumen, carga máxima, sesiones y 1RM con porcentaje de mejora respecto al periodo previo.
              </li>
              <li>
                <strong>Comparativa entre ejercicios:</strong> enfrenta dos movimientos en una misma gráfica con resumen lado a lado.
              </li>
              <li>
                <strong>Resumen de cardio:</strong> sesiones, kilómetros y mejor ritmo del periodo dentro de Progreso.
              </li>
            </ul>
          </div>

          {/* Item 4: Onboarding Guide */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm mb-1.5">
              <HelpCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Tutorial de bienvenida (botón ?)</span>
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Nueva guía interactiva de 5 pasos disponible la primera vez o cuando quieras desde el botón <strong>?</strong> del encabezado.
            </p>
          </div>
        </div>

        {/* Footer actions */}
        <div className="p-4 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2 shrink-0">
          {onOpenOnboarding && (
            <button
              type="button"
              onClick={() => {
                handleDismiss();
                onOpenOnboarding();
              }}
              className="min-h-[44px] py-2 px-3 rounded-xl text-xs font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors flex items-center justify-center gap-1.5"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Ver guía</span>
            </button>
          )}

          {onOpenStorageSettings && (
            <button
              type="button"
              onClick={() => {
                handleDismiss();
                onOpenStorageSettings();
              }}
              className="min-h-[44px] py-2 px-3 rounded-xl text-xs font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors flex items-center justify-center gap-1.5"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Almacenamiento</span>
            </button>
          )}

          {onOpenProgress && (
            <button
              type="button"
              onClick={() => {
                handleDismiss();
                onOpenProgress();
              }}
              className="min-h-[44px] py-2 px-3 rounded-xl text-xs font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors flex items-center justify-center gap-1.5"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Progreso</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDismiss}
            className="flex-1 min-w-[140px] min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-bold bg-teal-600 dark:bg-cyan-500 text-white hover:bg-teal-700 dark:hover:bg-cyan-400 transition-colors shadow-sm active:scale-[0.98] flex items-center justify-center gap-1.5"
          >
            <span>¡Entendido!</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
