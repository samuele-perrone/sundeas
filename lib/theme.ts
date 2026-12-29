/**
 * Shared by the server layout and the client toggle, so it must stay OUT of any "use client" file:
 * from there the layout gets a lazy client reference instead of the string, and React hydration
 * intermittently fails (error #418) when that chunk hasn't loaded yet.
 */
export const STORAGE_KEY = "theme";

/** Runs before first paint (inlined in <head>) so the page never flashes the wrong theme. */
export const THEME_SCRIPT = `(function(){var k='${STORAGE_KEY}',m=matchMedia('(prefers-color-scheme: dark)');function a(){var t;try{t=localStorage.getItem(k)}catch(e){}document.documentElement.dataset.theme=t==='light'||t==='dark'?t:(m.matches?'dark':'light')}a();m.addEventListener('change',a)})()`;
