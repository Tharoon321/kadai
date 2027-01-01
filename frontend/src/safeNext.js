// Where to go after login. Only pages of this site: "//evil.com" and "/\\evil.com" both
// leave it in a browser, so let the URL parser decide instead of looking at the text.
export function safeNext(value) {
  if (!value?.startsWith('/')) return null
  const site = 'http://kadai.invalid'
  try {
    const url = new URL(value, site)
    return url.origin === site ? url.pathname + url.search + url.hash : null
  } catch {
    return null
  }
}
