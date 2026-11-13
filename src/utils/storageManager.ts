import { WorkoutSet, Exercise, WeeklySchedule, CardioWorkout } from '../types';

export type StorageMode = 'local' | 'cloud';
export type CloudProvider = 'google_drive' | 'onedrive' | 'cloud_file';

export const CURRENT_APP_VERSION = '2.6.0';

export const STORAGE_KEYS = {
  STORAGE_MODE: 'loggym_storage_mode_v1',
  STORAGE_PROMPTED_ONCE: 'loggym_storage_prompted_v1',
  CLOUD_PROVIDER: 'loggym_cloud_provider_v1',
  CLOUD_USER_EMAIL: 'loggym_cloud_user_email_v1',
  CLOUD_USER_NAME: 'loggym_cloud_user_name_v1',
  CLOUD_USER_PHOTO: 'loggym_cloud_user_photo_v1',
  CLOUD_FOLDER_NAME: 'loggym_cloud_folder_name_v1',
  CLOUD_FOLDER_ID: 'loggym_cloud_folder_id_v1',
  LAST_CLOUD_SYNC: 'loggym_last_cloud_sync_v1',
  LAST_SEEN_CHANGELOG_VERSION: 'loggym_last_seen_changelog_v1',
  ONBOARDING_SEEN: 'loggym_onboarding_seen_v1',
};

export interface AppDataSnapshot {
  version: string;
  exportDate: string;
  timestamp: number;
  sets: WorkoutSet[];
  exercises: Exercise[];
  schedule: WeeklySchedule;
  cardioWorkouts: CardioWorkout[];
}

export interface StoragePreference {
  mode: StorageMode | null;
  hasBeenPrompted: boolean;
  provider: CloudProvider;
  accountEmail?: string;
  accountName?: string;
  accountPhoto?: string;
  folderName: string;
  folderId?: string;
  lastSyncTimestamp?: number;
}

/**
 * Retrieve current storage preference
 */
export function getStoragePreference(): StoragePreference {
  try {
    const rawMode = localStorage.getItem(STORAGE_KEYS.STORAGE_MODE) as StorageMode | null;
    const prompted = localStorage.getItem(STORAGE_KEYS.STORAGE_PROMPTED_ONCE) === 'true';
    const provider = (localStorage.getItem(STORAGE_KEYS.CLOUD_PROVIDER) as CloudProvider) || 'google_drive';
    const accountEmail = localStorage.getItem(STORAGE_KEYS.CLOUD_USER_EMAIL) || undefined;
    const accountName = localStorage.getItem(STORAGE_KEYS.CLOUD_USER_NAME) || undefined;
    const accountPhoto = localStorage.getItem(STORAGE_KEYS.CLOUD_USER_PHOTO) || undefined;
    const folderName = localStorage.getItem(STORAGE_KEYS.CLOUD_FOLDER_NAME) || 'LogGym';
    const folderId = localStorage.getItem(STORAGE_KEYS.CLOUD_FOLDER_ID) || undefined;
    const lastSyncRaw = localStorage.getItem(STORAGE_KEYS.LAST_CLOUD_SYNC);
    const parsedSync = lastSyncRaw ? parseInt(lastSyncRaw, 10) : NaN;
    const lastSyncTimestamp = !isNaN(parsedSync) ? parsedSync : undefined;

    return {
      mode: rawMode === 'local' || rawMode === 'cloud' ? rawMode : null,
      hasBeenPrompted: prompted,
      provider,
      accountEmail,
      accountName,
      accountPhoto,
      folderName,
      folderId,
      lastSyncTimestamp,
    };
  } catch {
    return {
      mode: null,
      hasBeenPrompted: false,
      provider: 'google_drive',
      folderName: 'LogGym',
    };
  }
}

export interface StorageAccountExtra {
  accountName?: string;
  accountPhoto?: string;
  folderId?: string;
  clearAccount?: boolean;
}

/**
 * Set and persist storage preference (never stores OAuth tokens)
 */
export function setStoragePreference(
  mode: StorageMode,
  provider: CloudProvider = 'google_drive',
  accountEmail?: string,
  folderName: string = 'LogGym',
  extra?: StorageAccountExtra
): void {
  try {
    localStorage.setItem(STORAGE_KEYS.STORAGE_MODE, mode);
    localStorage.setItem(STORAGE_KEYS.STORAGE_PROMPTED_ONCE, 'true');
    localStorage.setItem(STORAGE_KEYS.CLOUD_PROVIDER, provider);
    localStorage.setItem(STORAGE_KEYS.CLOUD_FOLDER_NAME, (folderName || 'LogGym').trim() || 'LogGym');

    if (extra?.clearAccount) {
      localStorage.removeItem(STORAGE_KEYS.CLOUD_USER_EMAIL);
      localStorage.removeItem(STORAGE_KEYS.CLOUD_USER_NAME);
      localStorage.removeItem(STORAGE_KEYS.CLOUD_USER_PHOTO);
      localStorage.removeItem(STORAGE_KEYS.CLOUD_FOLDER_ID);
      return;
    }

    if (accountEmail) {
      localStorage.setItem(STORAGE_KEYS.CLOUD_USER_EMAIL, accountEmail);
    }
    if (extra?.accountName) {
      localStorage.setItem(STORAGE_KEYS.CLOUD_USER_NAME, extra.accountName);
    }
    if (extra?.accountPhoto) {
      localStorage.setItem(STORAGE_KEYS.CLOUD_USER_PHOTO, extra.accountPhoto);
    }
    if (extra?.folderId) {
      localStorage.setItem(STORAGE_KEYS.CLOUD_FOLDER_ID, extra.folderId);
    }
  } catch (e) {
    console.error('Error saving storage preference:', e);
  }
}

/**
 * Clear remembered Google account & folder metadata on explicit sign out
 */
export function clearCloudAccountMetadata(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.CLOUD_USER_EMAIL);
    localStorage.removeItem(STORAGE_KEYS.CLOUD_USER_NAME);
    localStorage.removeItem(STORAGE_KEYS.CLOUD_USER_PHOTO);
    localStorage.removeItem(STORAGE_KEYS.CLOUD_FOLDER_ID);
  } catch {
    // ignore
  }
}

/**
 * Persist only the cloud folder ID and name after verification
 */
export function saveCloudFolderMetadata(folderId: string, folderName: string): void {
  try {
    localStorage.setItem(STORAGE_KEYS.CLOUD_FOLDER_ID, folderId);
    localStorage.setItem(STORAGE_KEYS.CLOUD_FOLDER_NAME, (folderName || 'LogGym').trim() || 'LogGym');
  } catch {
    // ignore
  }
}

/**
 * Record timestamp of a successful real cloud sync
 */
export function updateLastCloudSyncTimestamp(ts: number = Date.now()): number {
  try {
    localStorage.setItem(STORAGE_KEYS.LAST_CLOUD_SYNC, String(ts));
  } catch {
    // ignore
  }
  return ts;
}

/**
 * Check if the first-time 5-step onboarding tutorial should be displayed
 */
export function shouldShowOnboarding(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.ONBOARDING_SEEN) !== 'true';
  } catch {
    return false;
  }
}

/**
 * Mark onboarding tutorial as seen
 */
export function markOnboardingSeen(): void {
  try {
    localStorage.setItem(STORAGE_KEYS.ONBOARDING_SEEN, 'true');
  } catch {
    // ignore
  }
}

/**
 * Check if the user needs to see the Changelog modal
 */
export function shouldShowChangelog(): boolean {
  try {
    const lastSeen = localStorage.getItem(STORAGE_KEYS.LAST_SEEN_CHANGELOG_VERSION);
    return lastSeen !== CURRENT_APP_VERSION;
  } catch {
    return false;
  }
}

/**
 * Mark current changelog as read
 */
export function markChangelogSeen(): void {
  try {
    localStorage.setItem(STORAGE_KEYS.LAST_SEEN_CHANGELOG_VERSION, CURRENT_APP_VERSION);
  } catch {
    // ignore
  }
}

/**
 * Create a full data backup snapshot of all app data
 */
export function createAppDataSnapshot(
  sets: WorkoutSet[],
  exercises: Exercise[],
  schedule: WeeklySchedule,
  cardioWorkouts: CardioWorkout[]
): AppDataSnapshot {
  return {
    version: CURRENT_APP_VERSION,
    exportDate: new Date().toISOString(),
    timestamp: Date.now(),
    sets,
    exercises,
    schedule,
    cardioWorkouts,
  };
}

/**
 * Download or share the backup JSON file
 */
export async function exportAndShareBackup(snapshot: AppDataSnapshot): Promise<boolean> {
  const jsonString = JSON.stringify(snapshot, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json' });
  const fileName = `LogGym_Backup_${new Date().toISOString().slice(0, 10)}.json`;

  // Try Web Share API (native share on mobile to Google Drive / OneDrive / iCloud / Files)
  if (navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], fileName, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'Copia de seguridad LogGym',
          text: 'Respaldo completo de entrenamientos de fuerza y cardio.',
          files: [file],
        });
        updateLastCloudSyncTimestamp();
        return true;
      }
    } catch (err: unknown) {
      if ((err as Error)?.name === 'AbortError') {
        return false;
      }
      console.warn('Native share failed, falling back to download:', err);
    }
  }

  // Fallback: standard file download
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  updateLastCloudSyncTimestamp();
  return true;
}

/**
 * Validate and parse an imported backup file
 */
export function parseAppDataSnapshot(jsonContent: string): AppDataSnapshot {
  const data = JSON.parse(jsonContent);
  if (!data || typeof data !== 'object') {
    throw new Error('El archivo no contiene un formato JSON válido.');
  }
  if (!Array.isArray(data.sets) && !Array.isArray(data.cardioWorkouts)) {
    throw new Error('El archivo no contiene datos de entrenamientos de LogGym.');
  }

  return {
    version: data.version || '1.0.0',
    exportDate: data.exportDate || new Date().toISOString(),
    timestamp: data.timestamp || Date.now(),
    sets: Array.isArray(data.sets) ? data.sets : [],
    exercises: Array.isArray(data.exercises) ? data.exercises : [],
    schedule: data.schedule && typeof data.schedule === 'object' ? data.schedule : (undefined as any),
    cardioWorkouts: Array.isArray(data.cardioWorkouts) ? data.cardioWorkouts : [],
  };
}
