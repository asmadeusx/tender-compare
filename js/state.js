// Модель состояния и undo/redo стек.
// Чистая логика, без DOM и сети.

const MAX_UNDO = 50;

export function createEmptyState() {
  return {
    contractors: [],
    positions: []
  };
}

export function validateState(state) {
  if (!state || typeof state !== 'object') return false;
  if (!Array.isArray(state.contractors)) return false;
  if (!Array.isArray(state.positions)) return false;
  return true;
}

export class StateManager {
  constructor(initialState) {
    this.state = validateState(initialState) ? initialState : createEmptyState();
    this.undoStack = [];
    this.redoStack = [];
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _notify() {
    for (const fn of this.listeners) fn(this.state);
  }

  getState() {
    return this.state;
  }

  pushUndo(label = 'Изменение') {
    this.undoStack.push({ state: JSON.parse(JSON.stringify(this.state)), label });
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  undo() {
    const prev = this.undoStack.pop();
    if (!prev) return null;
    this.redoStack.push({ state: JSON.parse(JSON.stringify(this.state)), label: 'Redo' });
    this.state = prev.state;
    this._notify();
    return prev.label;
  }

  redo() {
    const next = this.redoStack.pop();
    if (!next) return null;
    this.undoStack.push({ state: JSON.parse(JSON.stringify(this.state)), label: 'Undo' });
    this.state = next.state;
    this._notify();
    return next.label;
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  setState(newState, label = 'setState') {
    if (!validateState(newState)) return false;
    this.pushUndo(label);
    this.state = JSON.parse(JSON.stringify(newState));
    this._notify();
    return true;
  }
}

export function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
}