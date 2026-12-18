// Unit tests for mods/files-editor/compat.js — the pure Windows-path and
// image-header helpers, runnable under plain Node (no Herdr runtime needed).
import test from "node:test";
import assert from "node:assert/strict";
import { windowsLiteral, imageDims } from "../mods/files-editor/compat.js";

test("windowsLiteral: slashes become backslashes inside single quotes", () => {
  assert.equal(windowsLiteral("C:/Users/me/My Docs"), `'C:\\Users\\me\\My Docs'`);
});

test("windowsLiteral: inner single quotes are doubled, not escaped with backslash", () => {
  assert.equal(windowsLiteral("C:/it's/a's file.txt"), `'C:\\it''s\\a''s file.txt'`);
});

test("windowsLiteral: empty and missing paths become an empty quoted literal", () => {
  assert.equal(windowsLiteral(""), `''`);
  assert.equal(windowsLiteral(undefined), `''`);
  assert.equal(windowsLiteral(null), `''`);
});

test("windowsLiteral: parentheses and apostrophes survive untouched", () => {
  assert.equal(windowsLiteral("D:/Pro (x)'s/App"), `'D:\\Pro (x)''s\\App'`);
});

const u8 = (...bytes) => Uint8Array.from(bytes);

test("imageDims: PNG width/height come from the big-endian IHDR fields", () => {
  // 8-byte signature, then 8 placeholder bytes (IHDR length/type/CRC), then w,h as u32 big-endian.
  const b = u8(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0,
    0x00, 0x00, 0x07, 0x80, // 1920
    0x00, 0x00, 0x04, 0x38); // 1080
  assert.deepEqual(imageDims(b), { w: 1920, h: 1080 });
});

test("imageDims: GIF uses the little-endian logical screen size", () => {
  const b = u8(0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x10, 0x00, 0x20, 0x00); // 16x32
  assert.deepEqual(imageDims(b), { w: 16, h: 32 });
});

test("imageDims: BMP negative height (top-down rows) is reported positive", () => {
  const b = new Uint8Array(26);
  b[0] = 0x42; b[1] = 0x4d; // "BM"
  b[18] = 0x80; b[19] = 0x02; // 640 little-endian
  b[22] = 0x20; b[23] = 0xfe; b[24] = 0xff; b[25] = 0xff; // -480
  assert.deepEqual(imageDims(b), { w: 640, h: 480 });
});

// One JPEG marker segment: 0xFF, type, 16-bit length (payload + 2), payload.
const marker = (type, payload) => {
  const size = payload.length + 2;
  return [0xff, type, size >> 8, size & 0xff, ...payload];
};
// SOF0 frame header: precision, height, width, component count.
const sof = (h, w) => marker(0xc0, [8, h >> 8, h & 0xff, w >> 8, w & 0xff, 3]);

test("imageDims: JPEG walks markers until the SOF frame header", () => {
  // SOI, an APP0 segment, then SOF0 carrying 100x200.
  const b = u8(0xff, 0xd8, ...marker(0xe0, [0, 0]), ...sof(100, 200), 0x00);
  assert.deepEqual(imageDims(b), { w: 200, h: 100 });
});

test("imageDims: JPEG fill bytes and standalone markers are skipped", () => {
  const b = u8(0xff, 0xd8, 0xff, 0xff, 0x01, ...sof(10, 20), 0x00);
  assert.deepEqual(imageDims(b), { w: 20, h: 10 });
});

test("imageDims: JPEG component markers (DHT/DAC/EXT) carry no frame size and are skipped", () => {
  const b = u8(
    0xff, 0xd8,
    ...marker(0xc4, [0, 0]), // DHT
    ...marker(0xc8, [0, 0]), // JPG-extended sequential
    ...marker(0xcc, [0, 0]), // arithmetic-coded
    ...sof(5, 7),
    0x00,
  );
  assert.deepEqual(imageDims(b), { w: 7, h: 5 });
});

test("imageDims: scan data or a malformed segment length aborts the walk", () => {
  // SOS (DA) before any SOF: nothing to read yet.
  assert.equal(imageDims(u8(0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x00, 0x00, 0x00)), null);
  // Segment claiming size 1 is malformed.
  assert.equal(imageDims(u8(0xff, 0xd8, 0xff, 0xc0, 0x00, 0x01)), null);
});

test("imageDims: unknown or truncated containers return null", () => {
  assert.equal(imageDims(u8(0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50)), null); // RIFF/WEBP
  assert.equal(imageDims(u8(0x89, 0x50)), null); // too short for a PNG header
  assert.equal(imageDims(null), null);
  assert.equal(imageDims(undefined), null);
});