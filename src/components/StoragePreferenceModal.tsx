import React, { useState, useEffect, useRef } from 'react';
import {
  StorageMode,
  CloudProvider,
  setStoragePreference,
  createAppDataSnapshot,
  exportAndShareBackup,
  parseAppDataSnapshot,
  AppDataSnapshot,
  getStoragePreference,
} from '../utils/storageManager';
import {
  initAuth,
  googleSignIn,
  logout,
  writeWorkoutJsonToDrive,
  readWorkoutJsonFromDrive,
  listLogGymFolderFiles,
  getRememberedDriveAccount,
  getDriveFolderUrl,
  getCachedFolder,
  PRIMARY_DRIVE_FILE_NAME,
  GoogleDriveFileMeta,
  GoogleDriveUser,
  GoogleDriveFolder,
} from '../services/googleDriveService';
import { WorkoutSet, Exercise, WeeklySchedule, CardioWorkout } from '../types';
import {
  Cloud,
  Smartphone,
  CheckCircle2,
  Download,
  Upload,
  X,
  FileCheck,
  AlertCircle,
  AlertTriangle,
  Database,
  Folder,
  FolderCheck,
  Share2,
  ExternalLink,
  Check,
  Edit2,
  LogOut,
  ShieldCheck,
  RefreshCw,
  FileText,
  Clock,
} from 'lucide-react';

interface StoragePreferenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentMode: StorageMode | null;
  onModeChanged: (newMode: StorageMode, provider: CloudProvider) => void;
  sets: WorkoutSet[];
  exercises: Exercise[];
  schedule: WeeklySchedule;
  cardioWorkouts: CardioWorkout[];
  onImportFullBackup: (snapshot: AppDataSnapshot) => void;
  isInitialPrompt?: boolean;
}

export const StoragePreferenceModal: React.FC<StoragePreferenceModalProps> = ({
  isOpen,
  onClose,
  currentMode,
  onModeChanged,
  sets,
  exercises,
  schedule,
  cardioWorkouts,
  onImportFullBackup,
  isInitialPrompt = false,
}) => {
  const initialPref = getStoragePreference();
  const [selectedMode, setSelectedMode] = useState<StorageMode>(currentMode || 'local');
  const [selectedProvider, setSelectedProvider] = useState<CloudProvider>(
    initialPref.provider || 'google_drive'
  );
  const [activeTab, setActiveTab] = useState<'local' | 'google_drive' | 'onedrive'>(
    (currentMode === 'cloud' ? initialPref.provider || 'google_drive' : 'local') as
      | 'local'
      | 'google_drive'
      | 'onedrive'
  );

  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Active Google Drive session (in-memory token)
  const [googleUser, setGoogleUser] = useState<GoogleDriveUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [verifiedFolder, setVerifiedFolder] = useState<GoogleDriveFolder | null>(
    getCachedFolder()
  );
  const [driveFiles, setDriveFiles] = useState<GoogleDriveFileMeta[]>([]);

  // Remembered account metadata across reloads (when ~1h token has expired)
  const [rememberedUser, setRememberedUser] = useState<GoogleDriveUser | null>(
    () => getRememberedDriveAccount().user
  );
  const [rememberedFolder, setRememberedFolder] = useState<GoogleDriveFolder | null>(
    () => getRememberedDriveAccount().folder
  );

  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    actionType: 'write' | 'read';
  } | null>(null);

  // Folder Configuration
  const [folderName, setFolderName] = useState<string>(initialPref.folderName || 'LogGym');
  const [isEditingFolder, setIsEditingFolder] = useState<boolean>(false);
  const [folderInput, setFolderInput] = useState<string>(initialPref.folderName || 'LogGym');

  // Feedback notifications
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Refresh remembered account metadata whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    const rem = getRememberedDriveAccount();
    setRememberedUser(rem.user);
    setRememberedFolder(rem.folder);
    const pref = getStoragePreference();
    setFolderName(pref.folderName || 'LogGym');
    setFolderInput(pref.folderName || 'LogGym');
  }, [isOpen]);

  // Sync activeTab with selectedMode
  useEffect(() => {
    if (activeTab === 'local') {
      setSelectedMode('local');
    } else {
      setSelectedMode('cloud');
      setSelectedProvider(activeTab);
    }
  }, [activeTab]);

  // Initialize auth listener
  useEffect(() => {
    const unsub = initAuth(
      (user, token) => {
        setGoogleUser(user);
        setAuthToken(token);
        setRememberedUser(user);
        const activeF = getCachedFolder() || getRememberedDriveAccount().folder;
        setVerifiedFolder(activeF);
        setRememberedFolder(activeF);

        listLogGymFolderFiles(token, folderName)
          .then((files) => {
            setDriveFiles(files);
            const updatedFolder = getCachedFolder();
            if (updatedFolder) {
              setVerifiedFolder(updatedFolder);
              setRememberedFolder(updatedFolder);
            }
          })
          .catch((err: any) => {
            setSyncError(
              err?.message || 'No se pudo listar los archivos de la carpeta en Google Drive.'
            );
          });
      },
      () => {
        setGoogleUser(null);
        setAuthToken(null);
        setDriveFiles([]);
        const rem = getRememberedDriveAccount();
        setRememberedUser(rem.user);
        setRememberedFolder(rem.folder);
        setVerifiedFolder(rem.folder);
      }
    );
    return () => unsub();
  }, [folderName]);

  if (!isOpen) return null;

  const safeSets = Array.isArray(sets) ? sets : [];
  const safeCardio = Array.isArray(cardioWorkouts) ? cardioWorkouts : [];
  const safeExercises = Array.isArray(exercises) ? exercises : [];
  const totalLocalRecords = safeSets.length + safeCardio.length;

  const effectiveFolder =
    verifiedFolder && verifiedFolder.name === folderName
      ? verifiedFolder
      : rememberedFolder && rememberedFolder.name === folderName
      ? rememberedFolder
      : null;

  const lastSyncFormatted = (() => {
    const ts = getStoragePreference().lastSyncTimestamp;
    if (!ts) return null;
    try {
      return new Date(ts).toLocaleString();
    } catch {
      return null;
    }
  })();

  const handleSavePreference = () => {
    const currentFolder = folderName.trim() || 'LogGym';
    if (activeTab === 'google_drive') {
      const emailToSave = googleUser?.email || rememberedUser?.email || undefined;
      setStoragePreference('cloud', 'google_drive', emailToSave, currentFolder, {
        accountName: googleUser?.displayName || rememberedUser?.displayName,
        accountPhoto: googleUser?.photoURL || rememberedUser?.photoURL,
        folderId: effectiveFolder?.id,
      });
      onModeChanged('cloud', 'google_drive');
    } else if (activeTab === 'onedrive') {
      setStoragePreference('cloud', 'onedrive', undefined, currentFolder);
      onModeChanged('cloud', 'onedrive');
    } else {
      setStoragePreference('local', 'google_drive', undefined, currentFolder);
      onModeChanged('local', 'google_drive');
    }
    onClose();
  };

  const handleGoogleLogin = async (loginHint?: string) => {
    setIsProcessing(true);
    setSyncError(null);
    setSyncMessage(null);
    try {
      const res = await googleSignIn(folderName, loginHint);
      setGoogleUser(res.user);
      setAuthToken(res.accessToken);
      setVerifiedFolder(res.folder);
      setRememberedUser(res.user);
      setRememberedFolder(res.folder);

      const files = await listLogGymFolderFiles(res.accessToken, res.folder.name);
      setDriveFiles(files);

      setSyncMessage(
        `¡Conectado con ${res.user.email}! Carpeta «${res.folder.name}» verificada en tu Google Drive.`
      );
    } catch (err: any) {
      console.error('Google Sign-In error:', err);
      setGoogleUser(null);
      setAuthToken(null);
      setSyncError(
        err?.message ||
          'No se pudo iniciar sesión ni verificar la carpeta en Google Drive. Inténtalo nuevamente.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleGoogleLogout = async () => {
    setIsProcessing(true);
    setSyncError(null);
    try {
      await logout();
      setGoogleUser(null);
      setAuthToken(null);
      setRememberedUser(null);
      setRememberedFolder(null);
      setVerifiedFolder(null);
      setDriveFiles([]);
      setSyncMessage('Cuenta de Google desvinculada de este dispositivo.');
      setStoragePreference('local', 'google_drive', undefined, folderName, {
        clearAccount: true,
      });
    } catch {
      setSyncError('Error al cerrar la sesión de Google.');
    } finally {
      setIsProcessing(false);
    }
  };

  const executeWriteToDrive = async () => {
    if (!authToken) {
      setSyncError(
        'No hay una sesión activa de Google Drive. Toca «Reconectar con Google» primero.'
      );
      setConfirmDialog(null);
      return;
    }
    setIsProcessing(true);
    setSyncMessage(null);
    setSyncError(null);
    try {
      const snapshot = createAppDataSnapshot(safeSets, safeExercises, schedule, safeCardio);
      const res = await writeWorkoutJsonToDrive(authToken, snapshot, folderName);
      if (res.success) {
        setVerifiedFolder(res.folder);
        setRememberedFolder(res.folder);
        setSyncMessage(
          `¡Archivo guardado! "${res.fileName}" actualizado en tu carpeta «${res.folder.name}» (${safeSets.length} series y ${safeCardio.length} sesiones cardio).`
        );
        const files = await listLogGymFolderFiles(authToken, res.folder.name);
        setDriveFiles(files);
      }
    } catch (err: any) {
      console.error('Error writing to Drive:', err);
      setSyncError(err?.message || 'Error al escribir LogGym_Datos.json en Google Drive.');
    } finally {
      setIsProcessing(false);
      setConfirmDialog(null);
    }
  };

  const executeReadFromDrive = async () => {
    if (!authToken) {
      setSyncError(
        'No hay una sesión activa de Google Drive. Toca «Reconectar con Google» primero.'
      );
      setConfirmDialog(null);
      return;
    }
    setIsProcessing(true);
    setSyncMessage(null);
    setSyncError(null);
    try {
      const snapshot = await readWorkoutJsonFromDrive(authToken, folderName);
      onImportFullBackup(snapshot);
      setSyncMessage(
        `¡Restauración completada! Se cargaron ${snapshot.sets.length} series de fuerza y ${snapshot.cardioWorkouts.length} sesiones cardio desde «${folderName}».`
      );
    } catch (err: any) {
      console.error('Error reading from Drive:', err);
      setSyncError(err?.message || 'Error al leer los datos desde Google Drive.');
    } finally {
      setIsProcessing(false);
      setConfirmDialog(null);
    }
  };

  const handleSaveCustomFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanFolder = folderInput.trim() || 'LogGym';
    setFolderName(cleanFolder);
    setIsEditingFolder(false);
    setSyncError(null);

    if (cleanFolder !== rememberedFolder?.name) {
      setVerifiedFolder(null);
      setRememberedFolder(null);
      setDriveFiles([]);
    }

    setStoragePreference(selectedMode, selectedProvider, rememberedUser?.email, cleanFolder);

    if (authToken) {
      setIsProcessing(true);
      try {
        const files = await listLogGymFolderFiles(authToken, cleanFolder);
        setDriveFiles(files);
        const updated = getCachedFolder();
        if (updated) {
          setVerifiedFolder(updated);
          setRememberedFolder(updated);
        }
        setSyncMessage(`Carpeta «${cleanFolder}» verificada y lista en tu Google Drive.`);
      } catch (err: any) {
        setSyncError(
          err?.message || `No se pudo verificar la nueva carpeta «${cleanFolder}» en Drive.`
        );
      } finally {
        setIsProcessing(false);
      }
    } else {
      setSyncMessage(
        `Nombre de carpeta cambiado a «${cleanFolder}». Reconecta tu cuenta de Google para crearla o verificarla en Drive.`
      );
    }
  };

  const handleManualJsonBackup = async (providerLabel: 'OneDrive' | 'Respaldo') => {
    setIsProcessing(true);
    setSyncMessage(null);
    setSyncError(null);
    setExportSuccess(null);
    try {
      const snapshot = createAppDataSnapshot(safeSets, safeExercises, schedule, safeCardio);
      const ok = await exportAndShareBackup(snapshot);
      if (ok) {
        const msg =
          providerLabel === 'OneDrive'
            ? 'Archivo .json generado. Súbelo manualmente a tu carpeta de OneDrive desde la hoja de compartir o tus Descargas.'
            : 'Copia de seguridad .json generada y lista para guardar en tu teléfono o nube.';
        setExportSuccess(msg);
      }
    } catch (err: any) {
      setSyncError(err?.message || 'No se pudo generar el archivo de respaldo .json.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const snapshot = parseAppDataSnapshot(text);
        onImportFullBackup(snapshot);
        setImportStatus(
          `¡Restauración exitosa! Se recuperaron ${snapshot.sets.length} series de fuerza y ${snapshot.cardioWorkouts.length} sesiones cardio.`
        );
        setTimeout(() => setImportStatus(null), 6000);
      } catch (err: any) {
        setImportStatus(`Error al importar: ${err?.message || 'Archivo no válido'}`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col max-h-[88dvh] overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Compact Header */}
        <div className="px-4 pt-3.5 pb-2.5 sm:px-5 sm:pt-4 sm:pb-3 bg-gradient-to-r from-teal-500/10 via-slate-50 to-cyan-500/10 dark:from-teal-950/40 dark:via-slate-900 dark:to-cyan-950/30 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-teal-600 dark:bg-cyan-500 text-white flex items-center justify-center shadow-sm shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-tight truncate">
                  Almacenamiento y Nube Personal
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isInitialPrompt
                    ? '¿Dónde deseas guardar tus entrenamientos?'
                    : 'Cada usuario conecta su propia nube privada'}
                </p>
              </div>
            </div>
            {!isInitialPrompt && (
              <button
                type="button"
                onClick={onClose}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                aria-label="Cerrar ventana"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Segmented Mode Selector */}
          <div className="grid grid-cols-3 p-1 mt-3 bg-slate-100 dark:bg-slate-800/80 rounded-2xl gap-1 border border-slate-200/80 dark:border-slate-700/60">
            <button
              type="button"
              onClick={() => {
                setActiveTab('local');
                setSyncError(null);
                setSyncMessage(null);
              }}
              className={`min-h-[40px] py-1.5 px-1 sm:px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap ${
                activeTab === 'local'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-cyan-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>Teléfono</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('google_drive');
                setSyncError(null);
                setSyncMessage(null);
              }}
              className={`min-h-[40px] py-1.5 px-1 sm:px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap ${
                activeTab === 'google_drive'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-cyan-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Cloud className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              <span>Google Drive</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('onedrive');
                setSyncError(null);
                setSyncMessage(null);
              }}
              className={`min-h-[40px] py-1.5 px-1 sm:px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-all whitespace-nowrap ${
                activeTab === 'onedrive'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-cyan-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Folder className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              <span>OneDrive</span>
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 min-h-0 space-y-3.5 text-xs text-slate-600 dark:text-slate-300 overscroll-contain">
          {/* TAB 1: LOCAL */}
          {activeTab === 'local' && (
            <div className="space-y-3 animate-in fade-in duration-150">
              <div className="p-3.5 rounded-2xl bg-teal-50/70 dark:bg-cyan-950/30 border border-teal-200 dark:border-teal-800/60">
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm mb-1">
                  <Smartphone className="w-4 h-4 text-teal-600 dark:text-cyan-400 shrink-0" />
                  <span>Memoria local de este dispositivo</span>
                  <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-cyan-400 ml-auto shrink-0" />
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-[11px]">
                  Tus datos siempre se guardan primero en este dispositivo. Funciona 100% sin conexión a internet y sin compartir datos con servidores externos.
                </p>
              </div>

              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-bold text-slate-900 dark:text-white block truncate">
                      Registros en este dispositivo
                    </span>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {safeSets.length} series de fuerza · {safeCardio.length} sesiones cardio
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {totalLocalRecords > 0 && (
                    <button
                      type="button"
                      onClick={() => handleManualJsonBackup('Respaldo')}
                      disabled={isProcessing}
                      className="min-h-[44px] py-2 px-3 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-white font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Exportar .json</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>Importar .json</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: GOOGLE DRIVE (REAL BYOC API INTEGRATION) */}
          {activeTab === 'google_drive' && (
            <div className="space-y-3.5 animate-in fade-in duration-150">
              {/* Privacy & BYOC Explainer */}
              <div className="p-3 rounded-2xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1">
                  <p className="font-bold text-slate-900 dark:text-white text-xs">
                    Tu nube privada en tu propio Google Drive
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-[11px] break-words">
                    Cada usuario guarda sus datos en SU propio Drive. La app usa permiso limitado (<code className="font-mono font-semibold">drive.file</code>): solo puede leer y escribir los archivos que ella misma crea en «{folderName}», nunca tus otros archivos.
                  </p>
                </div>
              </div>

              {/* Account & Session Status */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold tracking-wide text-slate-500 dark:text-slate-400">
                    Cuenta de Google
                  </span>
                  {googleUser && authToken ? (
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>Sesión activa</span>
                    </span>
                  ) : rememberedUser ? (
                    <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>Reconexión requerida</span>
                    </span>
                  ) : null}
                </div>

                {googleUser && authToken ? (
                  /* Active Session */
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {googleUser.photoURL ? (
                        <img
                          src={googleUser.photoURL}
                          alt={googleUser.displayName}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full border border-teal-400 shrink-0 object-cover"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-teal-600 text-white font-bold flex items-center justify-center text-xs shrink-0">
                          {googleUser.email?.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white text-xs truncate">
                          {googleUser.displayName}
                        </p>
                        <p className="text-[11px] text-teal-700 dark:text-cyan-400 truncate font-mono">
                          {googleUser.email}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleGoogleLogout}
                      disabled={isProcessing}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                      title="Desvincular cuenta de Google"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                ) : rememberedUser ? (
                  /* Remembered Account — Token Expired (~1h by Google design) */
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/80">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {rememberedUser.photoURL ? (
                          <img
                            src={rememberedUser.photoURL}
                            alt={rememberedUser.displayName}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full border border-amber-400 shrink-0 object-cover"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-amber-600 text-white font-bold flex items-center justify-center text-xs shrink-0">
                            {rememberedUser.email?.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white text-xs truncate">
                            {rememberedUser.displayName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
                            {rememberedUser.email}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleGoogleLogout}
                        disabled={isProcessing}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                        title="Olvidar cuenta guardada"
                      >
                        <LogOut className="w-4 h-4" />
                      </button>
                    </div>

                    <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-xl p-2.5">
                      Por seguridad de Google, el permiso de acceso caduca cada ~1 hora o al recargar la app. Tus datos locales no se pierden; reconecta con un toque para sincronizar.
                    </p>

                    <button
                      type="button"
                      onClick={() => handleGoogleLogin(rememberedUser.email)}
                      disabled={isProcessing}
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 dark:bg-cyan-500 dark:hover:bg-cyan-400 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all disabled:opacity-50"
                    >
                      <RefreshCw className={`w-4 h-4 shrink-0 ${isProcessing ? 'animate-spin' : ''}`} />
                      <span className="truncate">
                        {isProcessing ? 'Reconectando...' : 'Reconectar con un toque'}
                      </span>
                    </button>
                  </div>
                ) : (
                  /* Not Connected Yet */
                  <div className="space-y-2.5">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Inicia sesión con tu Google para crear y verificar tu carpeta personal <strong className="text-slate-700 dark:text-slate-200">«{folderName}»</strong>:
                    </p>
                    <button
                      type="button"
                      onClick={() => handleGoogleLogin()}
                      disabled={isProcessing}
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-950 text-slate-800 dark:text-white font-bold text-xs border border-slate-300 dark:border-slate-700 flex items-center justify-center gap-2.5 shadow-sm active:scale-[0.99] transition-all disabled:opacity-50"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                        />
                      </svg>
                      <span>{isProcessing ? 'Conectando y verificando carpeta...' : 'Iniciar sesión con Google'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Dedicated Folder Section — HONEST VERIFICATION */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    Carpeta dedicada en Google Drive
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setFolderInput(folderName);
                      setIsEditingFolder(!isEditingFolder);
                    }}
                    className="text-[11px] text-teal-600 dark:text-cyan-400 hover:underline flex items-center gap-1 font-semibold shrink-0"
                  >
                    <Edit2 className="w-3 h-3" />
                    <span>{isEditingFolder ? 'Cancelar' : 'Cambiar nombre'}</span>
                  </button>
                </div>

                {isEditingFolder ? (
                  <form onSubmit={handleSaveCustomFolder} className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={folderInput}
                      onChange={(e) => setFolderInput(e.target.value)}
                      placeholder="LogGym"
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                    <button
                      type="submit"
                      className="min-h-[40px] py-1.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs transition-colors shrink-0"
                    >
                      Guardar
                    </button>
                  </form>
                ) : effectiveFolder?.id ? (
                  <div className="space-y-2">
                    <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/80 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <FolderCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="truncate font-mono text-emerald-800 dark:text-emerald-300 font-semibold">
                          Google Drive / {effectiveFolder.name}
                        </span>
                      </div>
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold shrink-0">
                        Verificada
                      </span>
                    </div>

                    <a
                      href={getDriveFolderUrl(effectiveFolder.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-900/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span>Ver carpeta en Drive</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </div>
                ) : (
                  <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <span className="leading-relaxed break-words">
                      Carpeta <strong>«{folderName}»</strong> aún no verificada en tu Google Drive. Inicia sesión arriba para crearla y comprobar su enlace real.
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                  <span>
                    Archivo único: <code className="font-mono font-bold text-slate-700 dark:text-slate-300">{PRIMARY_DRIVE_FILE_NAME}</code>
                  </span>
                  {lastSyncFormatted && (
                    <span className="tabular-nums">Último sync: {lastSyncFormatted}</span>
                  )}
                </div>
              </div>

              {/* Read / Write API Operations */}
              <div className="p-3.5 rounded-2xl bg-teal-50/60 dark:bg-cyan-950/30 border border-teal-200 dark:border-cyan-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-teal-800 dark:text-cyan-300">
                    Sincronización manual con Drive
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {safeSets.length} series · {safeCardio.length} cardio
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!authToken) {
                        handleGoogleLogin(rememberedUser?.email);
                        return;
                      }
                      setConfirmDialog({
                        isOpen: true,
                        title: '¿Guardar en Google Drive?',
                        description: `Se guardará ${PRIMARY_DRIVE_FILE_NAME} con ${safeSets.length} series de fuerza y ${safeCardio.length} sesiones de cardio en tu carpeta «${folderName}».`,
                        actionType: 'write',
                      });
                    }}
                    disabled={isProcessing}
                    className="min-h-[44px] py-2.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-[0.98] text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-sm disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>Guardar en Drive</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!authToken) {
                        handleGoogleLogin(rememberedUser?.email);
                        return;
                      }
                      setConfirmDialog({
                        isOpen: true,
                        title: '¿Restaurar desde Google Drive?',
                        description: `Se leerá ${PRIMARY_DRIVE_FILE_NAME} (o respaldos anteriores) desde tu carpeta «${folderName}» para reemplazar tus datos actuales en este dispositivo.`,
                        actionType: 'read',
                      });
                    }}
                    disabled={isProcessing}
                    className="min-h-[44px] py-2.5 px-3 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    <span>Restaurar de Drive</span>
                  </button>
                </div>

                {driveFiles.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-white/85 dark:bg-slate-900/85 border border-teal-100 dark:border-teal-900/60 space-y-1 text-[11px]">
                    <span className="font-bold text-teal-800 dark:text-cyan-300 block">
                      Archivos encontrados en «{folderName}»:
                    </span>
                    {driveFiles.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-600 dark:text-slate-400"
                      >
                        <span className="truncate flex items-center gap-1 min-w-0">
                          <FileText className="w-3 h-3 text-sky-500 shrink-0" />
                          <span className="truncate">{f.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {new Date(f.modifiedTime).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Status alerts */}
              {syncMessage && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[11px] flex items-start gap-2 animate-in fade-in">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="min-w-0 break-words leading-relaxed">{syncMessage}</span>
                </div>
              )}

              {syncError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-[11px] flex items-start gap-2 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <span className="min-w-0 break-words leading-relaxed">{syncError}</span>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: ONEDRIVE — HONEST MANUAL BACKUP */}
          {activeTab === 'onedrive' && (
            <div className="space-y-3.5 animate-in fade-in duration-150">
              <div className="p-3.5 rounded-2xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 flex items-start gap-2.5">
                <Folder className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1">
                  <p className="font-bold text-slate-900 dark:text-white text-xs">
                    OneDrive mediante respaldo manual (.json)
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-[11px] break-words">
                    Por ahora OneDrive funciona como respaldo manual: descargas o compartes tu archivo <code className="font-mono font-semibold">.json</code> y lo guardas tú mismo en tu app de OneDrive (no crea carpetas automáticamente).
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                <strong className="text-slate-800 dark:text-slate-100 block mb-0.5">
                  ¿Por qué es manual?
                </strong>
                La sincronización automática con OneDrive requiere registrar una aplicación en Microsoft Azure (Client ID con MSAL y permiso <code className="font-mono">Files.ReadWrite</code> de Microsoft Graph). Si buscas guardado automático en un toque, usa la pestaña <strong>Google Drive</strong>.
              </div>

              {/* Honest Manual Actions for OneDrive */}
              <div className="p-3.5 rounded-2xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 space-y-2.5">
                <span className="text-[11px] font-bold text-blue-800 dark:text-blue-300 block">
                  Respaldo y restauración manual
                </span>

                <button
                  type="button"
                  onClick={() => handleManualJsonBackup('OneDrive')}
                  disabled={isProcessing}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-50"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>
                    {isProcessing ? 'Preparando archivo...' : 'Descargar / Compartir .json para OneDrive'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Importar respaldo .json desde OneDrive / Archivos</span>
                </button>
              </div>
            </div>
          )}

          {/* Hidden File Input for Importing */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleFileChange}
            className="hidden"
          />

          {exportSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[11px] flex items-start gap-2 animate-in fade-in">
              <FileCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span className="min-w-0 break-words leading-relaxed">{exportSuccess}</span>
            </div>
          )}

          {importStatus && (
            <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300 text-[11px] flex items-start gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-teal-600" />
              <span className="min-w-0 break-words leading-relaxed">{importStatus}</span>
            </div>
          )}
        </div>

        {/* Confirmation Modal for Google Drive Mutating Operations */}
        {confirmDialog && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
            <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-3">
              <div className="flex items-center gap-2.5 text-amber-600 dark:text-amber-400 font-bold text-sm">
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <span>{confirmDialog.title}</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {confirmDialog.description}
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmDialog(null)}
                  className="min-h-[42px] py-2 px-3.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirmDialog.actionType === 'write') {
                      executeWriteToDrive();
                    } else {
                      executeReadFromDrive();
                    }
                  }}
                  className="min-h-[42px] py-2 px-4 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white transition-colors shadow-sm"
                >
                  Confirmar
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Compact Sticky Footer */}
        <div className="p-3 sm:p-4 bg-slate-50 dark:bg-slate-900 border-t border-slate-200/80 dark:border-slate-800 flex items-center gap-2 shrink-0 z-10">
          {!isInitialPrompt && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors"
            >
              Cerrar
            </button>
          )}

          <button
            type="button"
            onClick={handleSavePreference}
            className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-bold bg-teal-600 dark:bg-cyan-500 text-white hover:bg-teal-700 dark:hover:bg-cyan-400 transition-colors shadow-sm active:scale-[0.98] flex items-center justify-center gap-1.5"
          >
            <span>{isInitialPrompt ? 'Guardar y Continuar' : 'Confirmar Preferencia'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
