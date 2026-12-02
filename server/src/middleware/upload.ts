import multer from 'multer'

const MB = 1024 * 1024

// Files are held in memory just long enough to check their real type, then sent to Supabase Storage.
// Size limits are enforced while the upload streams in, so oversized files are rejected early.
export const COVER_MAX_BYTES = 2 * MB
export const BOOK_MAX_BYTES = 50 * MB

export const uploadCover = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: COVER_MAX_BYTES, files: 1, fields: 0 },
}).single('file')

export const uploadBook = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: BOOK_MAX_BYTES, files: 1, fields: 0 },
}).single('file')
