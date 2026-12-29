const ACTIVE_KEY = 'zoompro:ifc:offline-active:v1';
const LIBRARY_KEY = 'zoompro:ifc:offline-scenes:v1';
const MAX_SCENES = 12;

function getStorage() {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function saveActiveOfflineScene({ elements = [], name = 'Aktuální 3D scéna', mountingNotes = [] } = {}) {
  const storage = getStorage();
  if (!storage || !Array.isArray(elements)) return false;
  try {
    const payload = {
      name,
      savedAt: new Date().toISOString(),
      elements: elements.slice(0, 400),
      mountingNotes: Array.isArray(mountingNotes) ? mountingNotes.slice(0, 50) : []
    };
    storage.setItem(ACTIVE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveOfflineScene() {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.elements) && parsed.elements.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function listOfflineScenes() {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(LIBRARY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveNamedOfflineScene({ id = null, name, elements = [], mountingNotes = [] }) {
  const storage = getStorage();
  if (!storage) return [];
  const cleanName = String(name || 'Offline 3D scéna').trim().slice(0, 120);
  const existing = listOfflineScenes();
  const entry = {
    id: id || `offline-${Date.now().toString(36)}`,
    name: cleanName,
    savedAt: new Date().toISOString(),
    count: Array.isArray(elements) ? elements.length : 0,
    elements: Array.isArray(elements) ? elements.slice(0, 400) : [],
    mountingNotes: Array.isArray(mountingNotes) ? mountingNotes.slice(0, 50) : []
  };
  const next = [entry, ...existing.filter((s) => s.id !== entry.id && s.name !== cleanName)].slice(0, MAX_SCENES);
  try {
    storage.setItem(LIBRARY_KEY, JSON.stringify(next));
  } catch {
    // Pokud je localStorage plné, ponech aspoň nejnovější 3 scény
    try { storage.setItem(LIBRARY_KEY, JSON.stringify(next.slice(0, 3))); } catch { /* ignore */ }
  }
  return next;
}

export function deleteOfflineScene(sceneId) {
  const storage = getStorage();
  if (!storage) return [];
  const next = listOfflineScenes().filter((s) => s.id !== sceneId);
  try {
    storage.setItem(LIBRARY_KEY, JSON.stringify(next));
  } catch { /* ignore */ }
  return next;
}
