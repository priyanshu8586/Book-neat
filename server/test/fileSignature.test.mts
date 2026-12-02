// Uploads are judged by their real bytes, never by file name or Content-Type.
import assert from 'node:assert/strict'
import { detectBook, detectImage, isEpub, isPdf } from '../src/lib/fileSignature.ts'

let n = 0
const ok = (name: string, fn: () => void) => { try { fn(); n++; console.log('ok  ', name) } catch (e) { process.exitCode = 1; console.log('FAIL', name, '\n   ', (e as Error).message) } }

const epub = (mime = 'application/epub+zip', name = 'mimetype') => Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(26), Buffer.from(name), Buffer.from(mime), Buffer.alloc(40)])
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)])
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(8)])

ok('JPG, PNG and WebP are recognised by their bytes', () => { assert.equal(detectImage(jpg)?.mime, 'image/jpeg'); assert.equal(detectImage(png)?.mime, 'image/png'); assert.equal(detectImage(webp)?.mime, 'image/webp') })
ok('HTML / text / SVG / GIF / EXE pretending to be images are rejected', () => {
  for (const b of [Buffer.from('<html><script>alert(1)</script>'), Buffer.from('hello world, definitely a png'), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), Buffer.from('GIF89a......'), Buffer.from('MZ\x90\x00\x03\x00'), Buffer.alloc(0)]) assert.equal(detectImage(b), null)
})
ok('PDF: header within the first 1 KB is accepted, later or missing is not', () => {
  assert.ok(isPdf(Buffer.from('%PDF-1.7\n...')))
  assert.ok(isPdf(Buffer.concat([Buffer.alloc(900), Buffer.from('%PDF-1.4')])))
  assert.ok(!isPdf(Buffer.concat([Buffer.alloc(1100), Buffer.from('%PDF-1.4')])))
  assert.ok(!isPdf(Buffer.from('just text')))
})
ok('EPUB: needs the uncompressed "mimetype" entry with the right content', () => {
  assert.ok(isEpub(epub()))
  assert.ok(!isEpub(epub('application/zip')))
  assert.ok(!isEpub(epub('application/epub+zip', 'othername')))
  assert.ok(!isEpub(Buffer.from('PK\x03\x04 but far too short')))
})
ok('detectBook reports the format; executables, images and archives are not books', () => {
  assert.deepEqual(detectBook(Buffer.from('%PDF-1.7')), { format: 'pdf', mime: 'application/pdf' })
  assert.deepEqual(detectBook(epub()), { format: 'epub', mime: 'application/epub+zip' })
  for (const b of [Buffer.from('MZ\x90\x00'), png, jpg, Buffer.from('#!/bin/sh\nrm -rf /'), Buffer.from('PK\x03\x04plain zip')]) assert.equal(detectBook(b), null)
})
console.log(`\n${n} passed`)
