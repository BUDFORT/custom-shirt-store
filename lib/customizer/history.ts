export type EditorHistory<T> = Readonly<{ past: readonly T[]; future: readonly T[] }>;

export const createEditorHistory = <T>(): EditorHistory<T> => ({ past: [], future: [] });

export const transformsEqual = (
  left: { x: number; y: number; width: number; height: number; rotationDeg: number },
  right: { x: number; y: number; width: number; height: number; rotationDeg: number },
  tolerance = 0.01,
) => Object.keys(left).every((key) => Math.abs(left[key as keyof typeof left] - right[key as keyof typeof right]) < tolerance);

export const commitHistory = <T>(history: EditorHistory<T>, previous: T, next: T, changed: boolean, limit = 40): EditorHistory<T> =>
  changed ? { past: [...history.past.slice(-(limit - 1)), previous], future: [] } : history;

export const undoHistory = <T>(history: EditorHistory<T>, current: T): Readonly<{ history: EditorHistory<T>; state: T }> | null => {
  const state = history.past.at(-1);
  return state === undefined ? null : { state, history: { past: history.past.slice(0, -1), future: [current, ...history.future] } };
};

export const redoHistory = <T>(history: EditorHistory<T>, current: T): Readonly<{ history: EditorHistory<T>; state: T }> | null => {
  const [state, ...future] = history.future;
  return state === undefined ? null : { state, history: { past: [...history.past, current], future } };
};
