// Brevo send rules of `POST /v3/smtp/email` beyond field types (#174), from the send
// reference (https://developers.brevo.com/reference/send-transac-email) and the batch guide
// (https://developers.brevo.com/docs/batch-send-transactional-emails), checked 29/11/2026.

/** « Supported file extensions » of the `attachment` field. */
export const BREVO_ATTACHMENT_EXTENSIONS: ReadonlySet<string> = new Set(
  (
    'xlsx xls ods docx docm doc csv pdf txt gif jpg jpeg png tif tiff rtf bmp cgm css shtml ' +
    'html htm zip xml ppt pptx tar ez ics mobi msg pub eps odt mp3 m4a m4v wma ogg flac wav ' +
    'aif aifc aiff mp4 mov avi mkv mpeg mpg wmv pkpass xlsm'
  ).split(' '),
)

/** « Individual `params` objects must not exceed 100 KB », 1000 KB across all versions. */
export const BREVO_MAX_PARAMS_BYTES = 100 * 1024
export const BREVO_MAX_TOTAL_PARAMS_BYTES = 1000 * 1024

/**
 * « Standard email headers are not supported » in `headers`: the ones Brevo builds from the
 * body fields and the MIME structure (the exact list is to verify live, #107).
 */
export const BREVO_STANDARD_HEADERS: ReadonlySet<string> = new Set([
  'bcc',
  'cc',
  'content-transfer-encoding',
  'content-type',
  'date',
  'from',
  'message-id',
  'mime-version',
  'reply-to',
  'return-path',
  'sender',
  'subject',
  'to',
])

/** Header keys Brevo reads itself and that keep their spelling (`sender.ip`, idempotency). */
const KEPT_NAMES = new Set(['sender.ip', 'idempotencykey'])

/**
 * « Header names must use Title-Case-Format … Headers not in this format are automatically
 * converted »: the first letter of each hyphen-separated word is upper-cased.
 */
export function brevoHeaderName(name: string): string {
  if (KEPT_NAMES.has(name.toLowerCase())) return name
  return name
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('-')
}

/** Extension checked by the allowlist: the `name`, else the last segment of the `url`. */
export function brevoAttachmentExtension(a: { name?: string | undefined; url?: string }) {
  const source = a.name ?? a.url?.split(/[?#]/)[0]?.split('/').pop() ?? ''
  return /\.([^./\\]+)$/.exec(source)?.[1]?.toLowerCase() ?? null
}

/** UTF-8 size of a `params` object as sent (JSON). */
export const paramsBytes = (params: Record<string, unknown> | undefined): number =>
  params ? new TextEncoder().encode(JSON.stringify(params)).byteLength : 0
