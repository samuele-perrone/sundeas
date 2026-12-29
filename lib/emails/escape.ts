/** Escape every string in a value before it goes into email HTML (headlines and AI text are untrusted). */
export function escapeDeep<T>(value: T): T {
  if (typeof value === "string") {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;") as T;
  }
  if (Array.isArray(value)) return value.map(escapeDeep) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, escapeDeep(v)])) as T;
  }
  return value;
}

/** Only web links; anything else (javascript:, data:) becomes "#". */
export const safeUrl = (url: string) => (/^https?:\/\//i.test(url) ? url : "#");
