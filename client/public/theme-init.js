// Apply the saved theme before first paint to avoid a light/dark flash.
// Kept as a separate file (not inline) so the Content-Security-Policy can forbid inline scripts.
try {
  var t = localStorage.getItem('booknest-theme')
  if (!t) t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  if (t === 'dark') document.documentElement.classList.add('dark')
} catch (e) {}
