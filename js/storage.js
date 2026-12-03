// Работа с сервером (/api/state) и localStorage как фолбэк.

const LS_KEY = 'svod-tender-state-v1';

export async function loadState() {
  try {
    const res = await fetch('/api/state');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    if (json && json.state) return json.state;
    return null;
  } catch (err) {
    console.warn('[svod] сервер недоступен, читаю localStorage:', err.message);
    try {
      const raw = localStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
}

export async function saveState(state) {
  const json = JSON.stringify(state);
  try {
    const res = await fetch('/api/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: json
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return true;
  } catch (err) {
    console.warn('[svod] сервер недоступен, пишу localStorage:', err.message);
    try {
      localStorage.setItem(LS_KEY, json);
      return true;
    } catch {
      return false;
    }
  }
}

export function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}