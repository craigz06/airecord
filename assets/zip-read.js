// Reads a .zip file in the browser one entry at a time, without loading the
// whole zip into memory, so a 2 GB Facebook download unzips fine.
//
// StoryholdZip.entries(file) resolves to [{ name, method, csize, size, offset }]
// (offset is the entry's local header). StoryholdZip.stream(file, entry)
// gives a ReadableStream of the entry's bytes. Stored (0) and deflate (8)
// entries only; ZIP64 sizes and offsets are understood.
(function () {
  'use strict';

  async function bytes(file, start, end) {
    return new DataView(await file.slice(start, end).arrayBuffer());
  }
  function u64(v, at) { return v.getUint32(at, true) + v.getUint32(at + 4, true) * 4294967296; }

  async function entries(file) {
    // End of central directory: in the last 64 KB + 22 bytes.
    var tailStart = Math.max(0, file.size - 65557);
    var tail = await bytes(file, tailStart, file.size);
    var eocd = -1;
    for (var i = tail.byteLength - 22; i >= 0; i--) {
      if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('This is not a zip file, or it is damaged.');
    var count = tail.getUint16(eocd + 10, true);
    var cdSize = tail.getUint32(eocd + 12, true);
    var cdOffset = tail.getUint32(eocd + 16, true);
    // ZIP64: the locator sits just before the end record.
    if ((count === 0xFFFF || cdOffset === 0xFFFFFFFF) && eocd >= 20 && tail.getUint32(eocd - 20, true) === 0x07064b50) {
      var rec = await bytes(file, u64(tail, eocd - 12), u64(tail, eocd - 12) + 56);
      if (rec.getUint32(0, true) === 0x06064b50) {
        count = u64(rec, 32); cdSize = u64(rec, 40); cdOffset = u64(rec, 48);
      }
    }
    var cd = await bytes(file, cdOffset, cdOffset + cdSize);
    var dec = new TextDecoder();
    var out = [];
    var p = 0;
    for (var n = 0; n < count && p + 46 <= cd.byteLength; n++) {
      if (cd.getUint32(p, true) !== 0x02014b50) break;
      var method = cd.getUint16(p + 10, true);
      var csize = cd.getUint32(p + 20, true);
      var size = cd.getUint32(p + 24, true);
      var nameLen = cd.getUint16(p + 28, true);
      var extraLen = cd.getUint16(p + 30, true);
      var commentLen = cd.getUint16(p + 32, true);
      var offset = cd.getUint32(p + 42, true);
      var name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
      // ZIP64 extra field: the full sizes and offset, in this order, for the
      // ones marked 0xFFFFFFFF.
      var e = p + 46 + nameLen, eEnd = e + extraLen;
      while (e + 4 <= eEnd) {
        var id = cd.getUint16(e, true), len = cd.getUint16(e + 2, true), q = e + 4;
        if (id === 0x0001) {
          if (size === 0xFFFFFFFF) { size = u64(cd, q); q += 8; }
          if (csize === 0xFFFFFFFF) { csize = u64(cd, q); q += 8; }
          if (offset === 0xFFFFFFFF) { offset = u64(cd, q); }
        }
        e += 4 + len;
      }
      out.push({ name: name, method: method, csize: csize, size: size, offset: offset });
      p += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  }

  async function stream(file, entry) {
    var head = await bytes(file, entry.offset, entry.offset + 30);
    if (head.getUint32(0, true) !== 0x04034b50) throw new Error('Damaged zip entry: ' + entry.name);
    var start = entry.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    var raw = file.slice(start, start + entry.csize).stream();
    if (entry.method === 0) return raw;
    if (entry.method === 8) return raw.pipeThrough(new DecompressionStream('deflate-raw'));
    throw new Error('Unsupported compression in ' + entry.name);
  }

  window.StoryholdZip = { entries: entries, stream: stream };
})();
