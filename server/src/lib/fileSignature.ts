// Uploads are checked by their real bytes ("magic numbers"), not by the filename or the
// Content-Type header, both of which the client controls.

export type ImageKind = { ext: 'jpg' | 'png' | 'webp'; mime: 'image/jpeg' | 'image/png' | 'image/webp' }

export function detectImage(buf: Buffer): ImageKind | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' }
  }
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: 'png', mime: 'image/png' }
  }
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' }
  }
  return null
}

export function isPdf(buf: Buffer): boolean {
  // A PDF header must appear within the first 1024 bytes.
  return buf.subarray(0, 1024).includes('%PDF-')
}

/** EPUB is a ZIP whose first entry is an uncompressed file named "mimetype" containing application/epub+zip. */
export function isEpub(buf: Buffer): boolean {
  return (
    buf.length > 60 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    buf[2] === 0x03 &&
    buf[3] === 0x04 &&
    buf.toString('ascii', 30, 38) === 'mimetype' &&
    buf.toString('ascii', 38, 58) === 'application/epub+zip'
  )
}

export function detectBook(buf: Buffer): { format: 'pdf' | 'epub'; mime: string } | null {
  if (isPdf(buf)) return { format: 'pdf', mime: 'application/pdf' }
  if (isEpub(buf)) return { format: 'epub', mime: 'application/epub+zip' }
  return null
}
