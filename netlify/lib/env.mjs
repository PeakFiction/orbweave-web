/* Read a setting. Netlify Functions expose environment variables through the Netlify global and process.env. */
export function env(name) {
  try { if (typeof Netlify !== 'undefined' && Netlify.env && Netlify.env.get) { const v = Netlify.env.get(name); if (v != null && v !== '') return v; } } catch (_) { /* not on Netlify */ }
  const v = typeof process !== 'undefined' && process.env ? process.env[name] : undefined;
  return v == null || v === '' ? undefined : v;
}
