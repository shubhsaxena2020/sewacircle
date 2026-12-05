// Readable model name for on-screen labels. The raw id (e.g. a gateway route like "cc/claude-sonnet-5-5") stays in the title tooltip and in /api/health.
// Only the gateway prefix is dropped and Claude ids are spelled out; any other id (e.g. an organiser's OpenAI model) is shown as given.
export function modelLabel(id: string | null | undefined): string {
  if (!id) return ''
  const bare = id.includes('/') ? id.slice(id.lastIndexOf('/') + 1) : id
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?$/.exec(bare)
  if (!m) return bare
  return `Claude ${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? '.' + m[3] : ''}`
}
