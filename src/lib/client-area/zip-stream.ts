/**
 * Constructor ZIP estándar PKZIP (STORE con CRC-32 IEEE y nombres UTF-8) sin dependencias externas.
 * Protege contra zip-slip sanitizando rutas relativas de entrada.
 */

export interface ZipEntryInput {
  path: string;
  data: Uint8Array;
  modifiedAt?: Date;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function sanitizeZipPath(raw: string): string {
  const parts = (raw || 'archivo')
    .replace(/\\/g, '/')
    .split('/')
    .map((p) => p.replace(/[\x00-\x1f:*?"<>|]/g, '_').trim())
    .filter((p) => p.length > 0 && p !== '.' && p !== '..');
  return parts.length > 0 ? parts.join('/') : 'archivo';
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

/**
 * Empaqueta múltiples archivos en un único Buffer ZIP válido (UTF-8, STORE).
 */
export function buildZipBuffer(entries: ZipEntryInput[]): Buffer {
  const enc = new TextEncoder();
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  const usedPaths = new Set<string>();
  let offset = 0;

  for (const entry of entries) {
    let safePath = sanitizeZipPath(entry.path);
    if (usedPaths.has(safePath.toLowerCase())) {
      const dot = safePath.lastIndexOf('.');
      const stem = dot > 0 ? safePath.slice(0, dot) : safePath;
      const ext = dot > 0 ? safePath.slice(dot) : '';
      let n = 2;
      while (usedPaths.has(`${stem}_${n}${ext}`.toLowerCase())) n++;
      safePath = `${stem}_${n}${ext}`;
    }
    usedPaths.add(safePath.toLowerCase());

    const nameBytes = enc.encode(safePath);
    const dataBytes = entry.data;
    const checksum = crc32(dataBytes);
    const { dosTime, dosDate } = toDosTimeDate(entry.modifiedAt || new Date());

    // Local File Header (30 bytes + filename)
    const localHeader = Buffer.alloc(30 + nameBytes.length);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed 2.0
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(0, 8); // compression method: STORE
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(dataBytes.length, 18);
    localHeader.writeUInt32LE(dataBytes.length, 22);
    localHeader.writeUInt16LE(nameBytes.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len
    Buffer.from(nameBytes).copy(localHeader, 30);

    const dataBuf = Buffer.from(dataBytes.buffer, dataBytes.byteOffset, dataBytes.byteLength);
    localParts.push(localHeader, dataBuf);

    // Central Directory File Header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46 + nameBytes.length);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(0, 10); // STORE
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(dataBytes.length, 20);
    centralHeader.writeUInt32LE(dataBytes.length, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // local header offset
    Buffer.from(nameBytes).copy(centralHeader, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + dataBuf.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // central dir start disk
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment len

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}
