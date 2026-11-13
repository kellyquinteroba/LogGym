import {
  AppDataSnapshot,
  CURRENT_APP_VERSION,
  getStoragePreference,
  setStoragePreference,
  saveCloudFolderMetadata,
  clearCloudAccountMetadata,
  updateLastCloudSyncTimestamp,
} from '../utils/storageManager';

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'];
export const PRIMARY_DRIVE_FILE_NAME = 'LogGym_Datos.json';
export const LEGACY_DRIVE_FILE_NAME = 'LogGym_Entrenamientos.json';

export interface GoogleDriveUser {
  email: string;
  displayName: string;
  photoURL?: string;
}

export interface GoogleDriveFileMeta {
  id: string;
  name: string;
  modifiedTime: string;
  size?: string;
}

export interface GoogleDriveFolder {
  id: string;
  name: string;
}

const DEFAULT_FALLBACK_CLIENT_ID =
  '274829857053-bjc3drjvkg30ae63j0qdgf5j695q25bn.apps.googleusercontent.com';

const GOOGLE_CLIENT_ID =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GOOGLE_CLIENT_ID) ||
  DEFAULT_FALLBACK_CLIENT_ID;

export const getDriveFolderUrl = (folderId: string): string =>
  `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;

export const getCurrentOrigin = (): string =>
  typeof window !== 'undefined' ? window.location.origin : '';

export const isUsingCustomClientId = (): boolean =>
  Boolean(
    typeof import.meta !== 'undefined' &&
      import.meta.env?.VITE_GOOGLE_CLIENT_ID &&
      import.meta.env.VITE_GOOGLE_CLIENT_ID !== DEFAULT_FALLBACK_CLIENT_ID
  );

// In-memory token & session cache (access tokens are NEVER stored in localStorage)
let cachedAccessToken: string | null = null;
let cachedUser: GoogleDriveUser | null = null;
let cachedFolder: GoogleDriveFolder | null = null;

type SimpleAuthListener = (user: GoogleDriveUser | null, token: string | null) => void;
type DriveAuthChangeListener = (
  user: GoogleDriveUser | null,
  token: string | null,
  folder: GoogleDriveFolder | null
) => void;

const simpleAuthListeners: SimpleAuthListener[] = [];
const driveAuthListeners: DriveAuthChangeListener[] = [];

export const getCachedToken = (): string | null => cachedAccessToken;
export const getAccessToken = async (): Promise<string | null> => cachedAccessToken;
export const getCachedFolder = (): GoogleDriveFolder | null => cachedFolder;

/**
 * Retrieve remembered account & folder metadata saved locally across reloads.
 * Note: This does NOT mean there is an active token; Google tokens expire after ~1 hour.
 */
export function getRememberedDriveAccount(): {
  user: GoogleDriveUser | null;
  folder: GoogleDriveFolder | null;
} {
  const pref = getStoragePreference();
  const user: GoogleDriveUser | null = pref.accountEmail
    ? {
        email: pref.accountEmail,
        displayName: pref.accountName || pref.accountEmail,
        photoURL: pref.accountPhoto,
      }
    : null;
  const folder: GoogleDriveFolder | null =
    pref.folderId && pref.folderName
      ? {
          id: pref.folderId,
          name: pref.folderName,
        }
      : null;
  return { user, folder };
}

function handleExpiredTokenError(): Error {
  cachedAccessToken = null;
  notifyAllListeners(cachedUser, null, cachedFolder);
  const err = new Error(
    'Tu permiso de acceso a Google Drive expiró (dura ~1 hora por seguridad). Tus datos en el teléfono están intactos; vuelve a tocar «Reconectar con Google» para continuar.'
  );
  (err as any).code = 'TOKEN_EXPIRED';
  return err;
}

function formatGoogleAuthError(rawError: string, rawDescription?: string): string {
  const combined = `${rawError || ''} ${rawDescription || ''}`.toLowerCase();
  const origin = getCurrentOrigin();

  if (combined.includes('access_denied')) {
    return 'Permiso denegado: no se otorgó acceso a Google Drive o la app está en modo prueba y tu correo no figura como usuario de prueba en Google Cloud Console.';
  }
  if (combined.includes('origin_mismatch') || combined.includes('redirect_uri_mismatch') || combined.includes('idpiframe')) {
    return `Dominio no autorizado por Google (${origin}). Agrega este origen exacto en «Orígenes de JavaScript autorizados» de tu OAuth Client ID (VITE_GOOGLE_CLIENT_ID) en Google Cloud Console.`;
  }
  if (combined.includes('popup_closed')) {
    return 'Cerraste la ventana de inicio de sesión antes de completar la autorización con Google.';
  }
  if (combined.includes('popup_failed_to_open')) {
    return 'El navegador bloqueó la ventana emergente de Google. Permite ventanas emergentes para este sitio e inténtalo de nuevo.';
  }
  return (
    rawDescription ||
    rawError ||
    `No se pudo completar el inicio de sesión con Google desde ${origin || 'este dominio'}.`
  );
}

/**
 * Helper to ensure Google Identity Services client is loaded
 */
async function ensureGsiClient(): Promise<any> {
  if (typeof window === 'undefined') return null;
  if ((window as any).google?.accounts?.oauth2) {
    return (window as any).google.accounts.oauth2;
  }

  return new Promise((resolve) => {
    let script = document.querySelector(
      'script[src*="accounts.google.com/gsi/client"]'
    ) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    let checks = 0;
    const interval = setInterval(() => {
      checks++;
      if ((window as any).google?.accounts?.oauth2) {
        clearInterval(interval);
        resolve((window as any).google.accounts.oauth2);
      } else if (checks > 40) {
        clearInterval(interval);
        resolve(null);
      }
    }, 100);
  });
}

export const initAuth = (
  onAuthSuccess?: (user: GoogleDriveUser, token: string) => void,
  onAuthFailure?: () => void
) => {
  const listener: SimpleAuthListener = (user, token) => {
    if (user && token) {
      if (onAuthSuccess) onAuthSuccess(user, token);
    } else {
      if (onAuthFailure) onAuthFailure();
    }
  };

  simpleAuthListeners.push(listener);

  if (cachedUser && cachedAccessToken) {
    listener(cachedUser, cachedAccessToken);
  } else {
    listener(null, null);
  }

  return () => {
    const idx = simpleAuthListeners.indexOf(listener);
    if (idx !== -1) simpleAuthListeners.splice(idx, 1);
  };
};

export const onDriveAuthChange = (
  callback: (
    user: GoogleDriveUser | null,
    token: string | null,
    folder: GoogleDriveFolder | null
  ) => void
): (() => void) => {
  driveAuthListeners.push(callback);
  callback(cachedUser, cachedAccessToken, cachedFolder);

  return () => {
    const idx = driveAuthListeners.indexOf(callback);
    if (idx !== -1) driveAuthListeners.splice(idx, 1);
  };
};

function notifyAllListeners(
  user: GoogleDriveUser | null,
  token: string | null,
  folder: GoogleDriveFolder | null
) {
  simpleAuthListeners.forEach((fn) => {
    try {
      fn(user, token);
    } catch (e) {
      console.warn('Simple auth listener error:', e);
    }
  });

  driveAuthListeners.forEach((fn) => {
    try {
      fn(user, token, folder);
    } catch (e) {
      console.warn('Drive auth listener error:', e);
    }
  });
}

/**
 * Interactive Sign-in with Google Account.
 * Strictly verifies both the user's Google profile AND the creation/existence of the dedicated Drive folder.
 * Never swallows folder errors or fabricates placeholder users.
 */
export const googleSignIn = async (
  targetFolderName?: string,
  loginHint?: string
): Promise<{ user: GoogleDriveUser; accessToken: string; folder: GoogleDriveFolder }> => {
  const gsi = await ensureGsiClient();
  if (!gsi) {
    throw new Error(
      'No se pudo cargar el servicio de inicio de sesión de Google. Verifica tu conexión a internet o desactiva bloqueadores de scripts.'
    );
  }

  const pref = getStoragePreference();
  const folderNameToUse = (targetFolderName || pref.folderName || 'LogGym').trim() || 'LogGym';

  return new Promise((resolve, reject) => {
    let settled = false;

    try {
      const tokenClientConfig: Record<string, any> = {
        client_id: GOOGLE_CLIENT_ID,
        scope:
          'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile',
        callback: async (resp: any) => {
          if (settled) return;

          if (resp?.error) {
            settled = true;
            reject(new Error(formatGoogleAuthError(resp.error, resp.error_description)));
            return;
          }

          const token = resp?.access_token;
          if (!token) {
            settled = true;
            reject(new Error('Google no devolvió un token de acceso válido.'));
            return;
          }

          // Verify scopes granted by the user
          if (resp.scope && !String(resp.scope).includes('drive.file')) {
            settled = true;
            reject(
              new Error(
                'No marcaste el permiso para crear y guardar archivos en tu carpeta de Google Drive. Vuelve a iniciar sesión y acepta el permiso.'
              )
            );
            return;
          }

          try {
            // 1. Verify real Google user profile (no invented fallback)
            const uRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: `Bearer ${token}` },
            });

            if (!uRes.ok) {
              throw new Error(
                'No se pudo obtener tu perfil de cuenta de Google. Intenta iniciar sesión nuevamente.'
              );
            }

            const uData = await uRes.json();
            if (!uData?.email) {
              throw new Error(
                'Google no devolvió tu correo electrónico. Verifica los permisos de perfil al iniciar sesión.'
              );
            }

            const user: GoogleDriveUser = {
              email: uData.email,
              displayName: uData.name || uData.email,
              photoURL: uData.picture || undefined,
            };

            // 2. Strictly verify or create dedicated folder in Google Drive (throws on failure!)
            const folder = await getOrCreateLogGymFolder(token, folderNameToUse);
            if (!folder?.id) {
              throw new Error(
                `No se pudo verificar ni crear la carpeta «${folderNameToUse}» en tu Google Drive.`
              );
            }

            // 3. Persist non-secret account & folder metadata locally, keep token in memory only
            cachedAccessToken = token;
            cachedUser = user;
            cachedFolder = folder;

            setStoragePreference('cloud', 'google_drive', user.email, folder.name, {
              accountName: user.displayName,
              accountPhoto: user.photoURL,
              folderId: folder.id,
            });

            notifyAllListeners(user, token, folder);
            settled = true;
            resolve({ user, accessToken: token, folder });
          } catch (stepErr: any) {
            // Do not pretend login succeeded if profile or folder creation failed
            cachedAccessToken = null;
            cachedUser = null;
            cachedFolder = null;
            notifyAllListeners(null, null, null);
            settled = true;
            reject(
              new Error(
                stepErr?.message ||
                  `Se autorizó la cuenta pero falló la creación de la carpeta «${folderNameToUse}» en Google Drive.`
              )
            );
          }
        },
        error_callback: (err: any) => {
          if (settled) return;
          settled = true;
          reject(new Error(formatGoogleAuthError(err?.type || 'auth_error', err?.message)));
        },
      };

      if (loginHint) {
        tokenClientConfig.hint = loginHint;
      } else {
        tokenClientConfig.prompt = 'select_account';
      }

      const client = gsi.initTokenClient(tokenClientConfig);
      client.requestAccessToken();
    } catch (err: any) {
      if (!settled) {
        settled = true;
        reject(new Error(formatGoogleAuthError('init_error', err?.message)));
      }
    }
  });
};

export const logout = async () => {
  if (
    cachedAccessToken &&
    typeof window !== 'undefined' &&
    (window as any).google?.accounts?.oauth2
  ) {
    try {
      (window as any).google.accounts.oauth2.revoke(cachedAccessToken, () => {});
    } catch {
      // ignore revoke errors
    }
  }
  cachedAccessToken = null;
  cachedUser = null;
  cachedFolder = null;
  clearCloudAccountMetadata();
  notifyAllListeners(null, null, null);
};

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Find or create dedicated folder in user's personal Google Drive.
 * Throws explicit error if Drive API rejects the request.
 */
export async function getOrCreateLogGymFolder(
  accessToken: string,
  folderName: string = 'LogGym'
): Promise<GoogleDriveFolder> {
  const safeName = folderName.trim() || 'LogGym';
  const escapedName = escapeDriveQueryValue(safeName);

  // 1. Search for existing non-trashed folder created by this app
  const query = encodeURIComponent(
    `name = '${escapedName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&spaces=drive&orderBy=createdTime asc`;

  const searchRes = await fetch(searchUrl, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (searchRes.status === 401) {
    throw handleExpiredTokenError();
  }

  if (!searchRes.ok) {
    const err = await searchRes.json().catch(() => ({}));
    const apiMsg = err.error?.message || '';
    if (searchRes.status === 403 && apiMsg.toLowerCase().includes('not been used')) {
      throw new Error(
        'La API de Google Drive no está habilitada en el proyecto de Google Cloud Console vinculado a esta app.'
      );
    }
    throw new Error(apiMsg || `Error buscando la carpeta «${safeName}» en Google Drive (${searchRes.status}).`);
  }

  const searchData = await searchRes.json();
  if (searchData.files && searchData.files.length > 0) {
    const existing: GoogleDriveFolder = {
      id: searchData.files[0].id,
      name: searchData.files[0].name,
    };
    cachedFolder = existing;
    saveCloudFolderMetadata(existing.id, existing.name);
    return existing;
  }

  // 2. Folder does not exist yet — create it
  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: safeName,
      mimeType: 'application/vnd.google-apps.folder',
      description: `Carpeta dedicada de LogGym (${safeName}) para tus entrenamientos y datos.`,
    }),
  });

  if (createRes.status === 401) {
    throw handleExpiredTokenError();
  }

  if (!createRes.ok) {
    const err = await createRes.json().catch(() => ({}));
    throw new Error(
      err.error?.message || `Error al crear la carpeta «${safeName}» en Google Drive (${createRes.status}).`
    );
  }

  const createdFolder = await createRes.json();
  if (!createdFolder?.id) {
    throw new Error(`Google Drive no devolvió el ID de la carpeta «${safeName}» creada.`);
  }

  const resFolder: GoogleDriveFolder = {
    id: createdFolder.id,
    name: createdFolder.name || safeName,
  };
  cachedFolder = resFolder;
  saveCloudFolderMetadata(resFolder.id, resFolder.name);
  return resFolder;
}

/**
 * Upload consolidated JSON data to a specific folder in Google Drive.
 * Unified filename: LogGym_Datos.json
 */
export async function uploadConsolidatedDataToDrive(
  accessToken: string,
  folderId: string,
  snapshot: AppDataSnapshot,
  fileName: string = PRIMARY_DRIVE_FILE_NAME
): Promise<{ success: boolean; fileId: string; fileName: string; timestamp: number }> {
  const escapedFileName = escapeDriveQueryValue(fileName);
  const query = encodeURIComponent(
    `name = '${escapedFileName}' and '${escapeDriveQueryValue(folderId)}' in parents and trashed = false`
  );
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`;

  const checkRes = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (checkRes.status === 401) {
    throw handleExpiredTokenError();
  }

  if (!checkRes.ok) {
    const err = await checkRes.json().catch(() => ({}));
    throw new Error(
      err.error?.message || `No se pudo verificar la carpeta en Google Drive (${checkRes.status}).`
    );
  }

  const checkData = await checkRes.json();
  const existingFile = checkData.files?.[0];
  const jsonContent = JSON.stringify(snapshot, null, 2);

  if (existingFile?.id) {
    const updateUrl = `https://www.googleapis.com/upload/drive/v3/files/${existingFile.id}?uploadType=media`;
    const updateRes = await fetch(updateUrl, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: jsonContent,
    });

    if (updateRes.status === 401) {
      throw handleExpiredTokenError();
    }

    if (!updateRes.ok) {
      const err = await updateRes.json().catch(() => ({}));
      throw new Error(err.error?.message || 'Error al actualizar LogGym_Datos.json en Google Drive.');
    }

    const ts = updateLastCloudSyncTimestamp();
    return {
      success: true,
      fileId: existingFile.id,
      fileName,
      timestamp: ts,
    };
  }

  // Create new file inside dedicated folder
  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType: 'application/json',
    description: 'Respaldo consolidado de LogGym',
  };

  const boundary = '-------LogGymConsolidated' + Math.random().toString(36).substring(2);
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const multipartBody =
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    delimiter +
    'Content-Type: application/json\r\n\r\n' +
    jsonContent +
    closeDelimiter;

  const createRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (createRes.status === 401) {
    throw handleExpiredTokenError();
  }

  if (!createRes.ok) {
    const err = await createRes.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Error al crear LogGym_Datos.json en Google Drive.');
  }

  const newFile = await createRes.json();
  const ts = updateLastCloudSyncTimestamp();
  return {
    success: true,
    fileId: newFile.id,
    fileName,
    timestamp: ts,
  };
}

/**
 * Save/write workout JSON file into the dedicated 'LogGym' folder in Google Drive.
 * Uses unified PRIMARY_DRIVE_FILE_NAME (LogGym_Datos.json).
 */
export async function writeWorkoutJsonToDrive(
  accessToken: string,
  data: AppDataSnapshot,
  folderName: string = 'LogGym'
): Promise<{ success: boolean; fileId: string; fileName: string; folder: GoogleDriveFolder; timestamp: number }> {
  const folder = await getOrCreateLogGymFolder(accessToken, folderName);
  const result = await uploadConsolidatedDataToDrive(
    accessToken,
    folder.id,
    data,
    PRIMARY_DRIVE_FILE_NAME
  );
  return {
    ...result,
    folder,
  };
}

/**
 * Read and download workout JSON file from the dedicated 'LogGym' folder in Google Drive.
 * Reads LogGym_Datos.json and accepts legacy LogGym_Entrenamientos.json for compatibility.
 */
export async function readWorkoutJsonFromDrive(
  accessToken: string,
  folderName: string = 'LogGym'
): Promise<AppDataSnapshot> {
  const folder = await getOrCreateLogGymFolder(accessToken, folderName);

  const query = encodeURIComponent(
    `'${escapeDriveQueryValue(folder.id)}' in parents and (name = '${PRIMARY_DRIVE_FILE_NAME}' or name = '${LEGACY_DRIVE_FILE_NAME}') and trashed = false`
  );
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc`;

  const checkRes = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (checkRes.status === 401) {
    throw handleExpiredTokenError();
  }

  if (!checkRes.ok) {
    const err = await checkRes.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Error buscando el archivo de datos en Google Drive.');
  }

  const checkData = await checkRes.json();
  const files: GoogleDriveFileMeta[] = checkData.files || [];

  // Prefer the newest file, preferring PRIMARY_DRIVE_FILE_NAME when timestamps tie
  const primaryFile = files.find((f) => f.name === PRIMARY_DRIVE_FILE_NAME);
  const file = primaryFile || files[0];

  if (!file?.id) {
    throw new Error(
      `No se encontró «${PRIMARY_DRIVE_FILE_NAME}» en la carpeta «${folder.name}» de tu Google Drive. Guarda primero un respaldo antes de restaurar.`
    );
  }

  const downloadUrl = `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`;
  const downloadRes = await fetch(downloadUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (downloadRes.status === 401) {
    throw handleExpiredTokenError();
  }

  if (!downloadRes.ok) {
    const err = await downloadRes.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Error al descargar los datos desde Google Drive.');
  }

  const rawJson = await downloadRes.json();

  return {
    version: rawJson.version || CURRENT_APP_VERSION,
    exportDate: rawJson.exportDate || new Date().toISOString(),
    timestamp: rawJson.timestamp || Date.now(),
    sets: Array.isArray(rawJson.sets) ? rawJson.sets : [],
    exercises: Array.isArray(rawJson.exercises) ? rawJson.exercises : [],
    schedule: rawJson.schedule || ({} as any),
    cardioWorkouts: Array.isArray(rawJson.cardioWorkouts) ? rawJson.cardioWorkouts : [],
  };
}

/**
 * List files inside the dedicated LogGym folder (no silent fallback on 401)
 */
export async function listLogGymFolderFiles(
  accessToken: string,
  folderName: string = 'LogGym'
): Promise<GoogleDriveFileMeta[]> {
  const folder = await getOrCreateLogGymFolder(accessToken, folderName);
  const query = encodeURIComponent(
    `'${escapeDriveQueryValue(folder.id)}' in parents and trashed = false`
  );
  const listUrl = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime,size)&orderBy=modifiedTime desc`;

  const res = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    throw handleExpiredTokenError();
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'No se pudo listar el contenido de la carpeta en Google Drive.');
  }

  const data = await res.json();
  return data.files || [];
}
