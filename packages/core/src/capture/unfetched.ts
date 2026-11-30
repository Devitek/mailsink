// Remote attachments not downloaded (D295, D324): with `MAILSINK_FETCH_ATTACHMENTS=false`,
// a Resend `path` or Brevo `url` attachment is stored as an empty placeholder and traced in
// `metadata.<dialect>.remoteAttachments` with `fetched: false`. The attachment row carries no
// flag, so a placeholder is an empty attachment named like an unfetched trace.

interface Trace {
  filename?: unknown
  fetched?: unknown
}

/** Names of the unfetched remote attachments, once per placeholder. */
export function unfetchedNames(metadata: Record<string, unknown> | null): (string | null)[] {
  const names: (string | null)[] = []
  for (const dialect of ['resend', 'brevo']) {
    const traces = (metadata?.[dialect] as { remoteAttachments?: unknown } | undefined)
      ?.remoteAttachments
    if (!Array.isArray(traces)) continue
    for (const t of traces as Trace[]) {
      if (t?.fetched === false) names.push(typeof t.filename === 'string' ? t.filename : null)
    }
  }
  return names
}

/** A predicate telling, in order, which attachments are unfetched placeholders. */
export function placeholderMatcher(metadata: Record<string, unknown> | null) {
  const pending = unfetchedNames(metadata)
  return (attachment: { filename: string | null; sizeBytes: number }): boolean => {
    if (attachment.sizeBytes !== 0) return false
    const index = pending.indexOf(attachment.filename)
    if (index < 0) return false
    pending.splice(index, 1)
    return true
  }
}
