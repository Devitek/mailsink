import { createHash } from 'node:crypto'
import { FilterError, type FilterFn, text } from './filter-types'

// Encoding and hash filters of the Brevo template language. The `aes_*` filters are not
// emulated: their output format is not documented, so a value encrypted here could not be
// decrypted like Brevo's (they stay unknown filters, the tag prints verbatim).

type Encoding = 'std' | 'raw_std' | 'url' | 'raw_url'
const ENCODINGS = new Set<string>(['std', 'raw_std', 'url', 'raw_url'])

function encoding(arg: unknown): Encoding {
  const name = arg === undefined ? 'std' : text(arg).trim()
  if (!ENCODINGS.has(name)) throw new FilterError('unknown base64 encoding')
  return name as Encoding
}

function encode(value: string, enc: Encoding): string {
  let out = Buffer.from(value, 'utf8').toString(enc.endsWith('url') ? 'base64url' : 'base64')
  if (enc === 'url') out = out.padEnd(Math.ceil(out.length / 4) * 4, '=')
  if (enc === 'raw_std') out = out.replace(/=+$/, '')
  return out
}

function decode(value: string, enc: Encoding): string {
  const re = enc.endsWith('url') ? /^[A-Za-z0-9_-]*={0,2}$/ : /^[A-Za-z0-9+/]*={0,2}$/
  if (!re.test(value)) throw new FilterError('not base64')
  return Buffer.from(value, enc.endsWith('url') ? 'base64url' : 'base64').toString('utf8')
}

const HASHES: Record<string, string> = {
  hash_md5: 'md5',
  hash_sha256: 'sha256',
  hash_sha256_224: 'sha224',
  hash_sha512: 'sha512',
  hash_sha512_224: 'sha512-224',
  hash_sha512_256: 'sha512-256',
  hash_sha512_384: 'sha384',
  hash_sha3_224: 'sha3-224',
  hash_sha3_256: 'sha3-256',
  hash_sha3_384: 'sha3-384',
  hash_sha3_512: 'sha3-512',
}

export const ENCODING_FILTERS: Record<string, FilterFn> = {
  base64_encode: (v, arg) => encode(text(v), encoding(arg)),
  base64_decode: (v, arg) => decode(text(v), encoding(arg)),
  ...Object.fromEntries(
    Object.entries(HASHES).map(([name, algorithm]): [string, FilterFn] => [
      name,
      (v) => createHash(algorithm).update(text(v), 'utf8').digest('hex'),
    ]),
  ),
}
