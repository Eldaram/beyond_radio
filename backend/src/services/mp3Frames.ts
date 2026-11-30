const SILENT_FRAME_SIZE = 417;
const ID3V2_HEADER_SIZE = 10;
const ID3V2_FOOTER_FLAG = 0x10;
const ID3V1_TAG_SIZE = 128;
const MAX_SYNC_SCAN_BYTES = 8192;

export function createSilentMp3Frame(): Buffer {
  const frame = Buffer.alloc(SILENT_FRAME_SIZE, 0);
  frame[0] = 0xff;
  frame[1] = 0xfb;
  frame[2] = 0x90;
  frame[3] = 0x00;
  return frame;
}

function readSyncsafeInt(raw: Buffer, offset: number): number {
  const b0 = raw.at(offset) ?? 0;
  const b1 = raw.at(offset + 1) ?? 0;
  const b2 = raw.at(offset + 2) ?? 0;
  const b3 = raw.at(offset + 3) ?? 0;
  return ((b0 & 0x7f) << 21) | ((b1 & 0x7f) << 14) | ((b2 & 0x7f) << 7) | (b3 & 0x7f);
}

function computeId3v2End(raw: Buffer): number {
  if (raw.length < ID3V2_HEADER_SIZE) {
    return 0;
  }
  const hasMagic = raw[0] === 0x49 && raw[1] === 0x44 && raw[2] === 0x33;
  if (!hasMagic) {
    return 0;
  }

  const flags = raw.at(5) ?? 0;
  const tagSize = readSyncsafeInt(raw, 6);
  const footerSize = (flags & ID3V2_FOOTER_FLAG) !== 0 ? ID3V2_HEADER_SIZE : 0;

  return Math.min(raw.length, ID3V2_HEADER_SIZE + tagSize + footerSize);
}

function computeId3v1Start(raw: Buffer, audioStart: number): number {
  const end = raw.length;
  if (end - audioStart < ID3V1_TAG_SIZE) {
    return end;
  }
  const tagOffset = end - ID3V1_TAG_SIZE;
  const hasTag = raw[tagOffset] === 0x54 && raw[tagOffset + 1] === 0x41 && raw[tagOffset + 2] === 0x47;
  return hasTag ? tagOffset : end;
}

export function findMp3SyncOffset(buffer: Buffer, start: number, end: number): number {
  const clampedStart = Math.max(0, Math.min(start, end));
  const scanLimit = Math.min(end - 1, clampedStart + MAX_SYNC_SCAN_BYTES);

  for (let index = clampedStart; index < scanLimit; index++) {
    const first = buffer[index] ?? 0;
    const second = buffer[index + 1] ?? 0;
    if (first === 0xff && (second & 0xe0) === 0xe0) {
      return index;
    }
  }

  return clampedStart;
}

export function stripId3Tags(raw: Buffer): Buffer {
  const audioStart = computeId3v2End(raw);
  const audioEnd = computeId3v1Start(raw, audioStart);
  const syncedStart = findMp3SyncOffset(raw, audioStart, audioEnd);

  if (syncedStart >= audioEnd) {
    return Buffer.alloc(0);
  }
  return raw.subarray(syncedStart, audioEnd);
}
