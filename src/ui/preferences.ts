// Sandboxed embeds and some privacy settings deny even reading localStorage.
// Keep preferences for this page when the browser won't persist them.
type Preference = 'veilfall-muted' | 'veilfall-name' | 'veilfall-narration';
const current = new Map<Preference, string>();

export function readPreference(key: Preference) {
  if (current.has(key)) return current.get(key);
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function savePreference(key: Preference, value: string) {
  current.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // The in-memory value still works until the page closes.
  }
}
