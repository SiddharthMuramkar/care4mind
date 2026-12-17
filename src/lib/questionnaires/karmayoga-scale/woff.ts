// WOFF 1.0 to OpenType/TrueType SFNT decoder using the Web Compression Streams API.
// Reconstructs an SFNT container from a WOFF 1.0 buffer so fontkit / pdf-lib can embed
// the site's subsetted .woff fonts without adding a compression dependency.

const WOFF_SIGNATURE = 0x774f4646 // 'wOFF'
const SFNT_TRUETYPE = 0x00010000
const SFNT_OPENTYPE = 0x4f54544f // 'OTTO'
const SFNT_APPLE_TRUETYPE = 0x74727565 // 'true'

const WOFF_HEADER_SIZE = 44
const WOFF_ENTRY_SIZE = 20
const SFNT_HEADER_SIZE = 12
const SFNT_ENTRY_SIZE = 16
// OpenType header fields searchRange and rangeShift are uint16 multiples of 16.
const MAX_SFNT_TABLES = 4095
const MAX_SFNT_SIZE = 16 * 1024 * 1024 // 16 MiB reconstructed SFNT cap
const INFLATE_CHUNK_SIZE = 16 * 1024
const MAX_UINT32 = 0xffffffff

interface WoffTableEntry {
  readonly tag: number
  readonly offset: number
  readonly compLength: number
  readonly origLength: number
  readonly origChecksum: number
}

function isSfntSignature(signature: number): boolean {
  return (
    signature === SFNT_TRUETYPE || signature === SFNT_OPENTYPE || signature === SFNT_APPLE_TRUETYPE
  )
}

function formatHex32(value: number): string {
  return `0x${value.toString(16).padStart(8, '0')}`
}

function formatTag(tag: number): string {
  return String.fromCharCode(
    (tag >>> 24) & 0xff,
    (tag >>> 16) & 0xff,
    (tag >>> 8) & 0xff,
    tag & 0xff,
  )
}

function pad4(length: number): number {
  return ((length + 3) & ~3) >>> 0
}

async function inflateZlib(
  compressed: Uint8Array<ArrayBuffer>,
  maxBytes: number,
): Promise<Uint8Array> {
  let inputOffset = 0
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      if (inputOffset >= compressed.byteLength) {
        controller.close()
        return
      }
      const end = Math.min(inputOffset + INFLATE_CHUNK_SIZE, compressed.byteLength)
      controller.enqueue(compressed.subarray(inputOffset, end))
      inputOffset = end
    },
  }).pipeThrough(new DecompressionStream('deflate'))

  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let totalLength = 0

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      totalLength += value.byteLength
      if (totalLength > maxBytes) {
        await reader.cancel().catch(() => {})
        throw new Error(`Decompressed data exceeds declared size (${maxBytes} bytes).`)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  if (chunks.length === 1 && chunks[0] !== undefined) {
    return chunks[0]
  }

  const output = new Uint8Array(totalLength)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

/**
 * Decode a WOFF 1.0 font buffer into an OpenType/TrueType SFNT buffer.
 * Returns the input buffer unchanged when it already has an SFNT signature.
 */
export async function woffToSfnt(woff: Uint8Array): Promise<Uint8Array> {
  if (woff.byteLength < 4) {
    throw new Error(`Font data is too short (${woff.byteLength} bytes): missing 4-byte signature.`)
  }

  const view = new DataView(woff.buffer, woff.byteOffset, woff.byteLength)
  const signature = view.getUint32(0, false)

  if (isSfntSignature(signature)) {
    if (woff.byteLength < SFNT_HEADER_SIZE) {
      throw new Error(
        `Truncated SFNT header: expected at least ${SFNT_HEADER_SIZE} bytes, got ${woff.byteLength}.`,
      )
    }
    return woff
  }

  if (signature !== WOFF_SIGNATURE) {
    throw new Error(
      `Unsupported font signature ${formatHex32(signature)}; expected WOFF 1.0 (${formatHex32(WOFF_SIGNATURE)}) or SFNT.`,
    )
  }

  if (woff.byteLength < WOFF_HEADER_SIZE) {
    throw new Error(
      `Truncated WOFF header: expected at least ${WOFF_HEADER_SIZE} bytes, got ${woff.byteLength}.`,
    )
  }

  const flavor = view.getUint32(4, false)
  if (!isSfntSignature(flavor)) {
    throw new Error(`Invalid WOFF font: unsupported SFNT flavor ${formatHex32(flavor)}.`)
  }

  const numTables = view.getUint16(12, false)
  const reserved = view.getUint16(14, false)

  if (reserved !== 0) {
    throw new Error(`Invalid WOFF font: reserved header field must be 0, got ${reserved}.`)
  }
  if (numTables === 0) {
    throw new Error('Invalid WOFF font: table count must be at least 1.')
  }
  if (numTables > MAX_SFNT_TABLES) {
    throw new Error(`Invalid WOFF font: table count ${numTables} exceeds SFNT limit.`)
  }

  const directoryEnd = WOFF_HEADER_SIZE + numTables * WOFF_ENTRY_SIZE
  if (directoryEnd > woff.byteLength) {
    throw new Error(
      `Truncated WOFF table directory: expected ${directoryEnd} bytes, got ${woff.byteLength}.`,
    )
  }

  const entries: WoffTableEntry[] = []
  const seenTags = new Set<number>()
  for (let i = 0; i < numTables; i += 1) {
    const pos = WOFF_HEADER_SIZE + i * WOFF_ENTRY_SIZE
    const tag = view.getUint32(pos, false)
    const offset = view.getUint32(pos + 4, false)
    const compLength = view.getUint32(pos + 8, false)
    const origLength = view.getUint32(pos + 12, false)
    const origChecksum = view.getUint32(pos + 16, false)

    if (seenTags.has(tag)) {
      throw new Error(`Invalid WOFF font: duplicate table tag "${formatTag(tag)}".`)
    }
    seenTags.add(tag)

    if (compLength > origLength) {
      throw new Error(
        `Invalid WOFF table "${formatTag(tag)}": compressed length (${compLength}) exceeds original length (${origLength}).`,
      )
    }
    if (origLength > MAX_UINT32 - 3) {
      throw new Error(
        `Invalid WOFF table "${formatTag(tag)}": original length (${origLength}) overflows 4-byte alignment.`,
      )
    }
    if (offset < directoryEnd) {
      throw new Error(
        `Invalid WOFF table "${formatTag(tag)}": offset (${offset}) overlaps header or table directory.`,
      )
    }
    if (offset > woff.byteLength || offset + compLength > woff.byteLength) {
      throw new Error(
        `Invalid WOFF table "${formatTag(tag)}": data range [${offset}, ${offset + compLength}) exceeds buffer length (${woff.byteLength}).`,
      )
    }

    entries.push({ tag, offset, compLength, origLength, origChecksum })
  }

  // Reject overlapping table byte ranges before inflating to prevent shared-slice amplification.
  const entriesByOffset = [...entries].sort(
    (a, b) => a.offset - b.offset || a.compLength - b.compLength,
  )
  let previousEnd = directoryEnd
  for (const entry of entriesByOffset) {
    if (entry.offset < previousEnd) {
      throw new Error(
        `Invalid WOFF table "${formatTag(entry.tag)}": data range [${entry.offset}, ${entry.offset + entry.compLength}) overlaps another table.`,
      )
    }
    previousEnd = entry.offset + entry.compLength
  }

  // Enforce the reconstructed SFNT size cap before inflating any table.
  const sfntDirectoryEnd = SFNT_HEADER_SIZE + numTables * SFNT_ENTRY_SIZE
  let totalSize = sfntDirectoryEnd
  for (const entry of entries) {
    totalSize += pad4(entry.origLength)
    if (totalSize > MAX_SFNT_SIZE) {
      throw new Error(
        `Reconstructed SFNT font exceeds maximum allowed size (${MAX_SFNT_SIZE} bytes).`,
      )
    }
  }

  // OpenType requires the SFNT table directory to be sorted by tag ascending for binary search.
  entries.sort((a, b) => a.tag - b.tag)

  const tables = await Promise.all(
    entries.map(async (entry): Promise<Uint8Array> => {
      if (entry.compLength === entry.origLength) {
        return woff.subarray(entry.offset, entry.offset + entry.compLength)
      }

      const compressed = new Uint8Array(
        woff.subarray(entry.offset, entry.offset + entry.compLength),
      )
      let inflated: Uint8Array
      try {
        inflated = await inflateZlib(compressed, entry.origLength)
      } catch (cause) {
        throw new Error(`Failed to decompress WOFF table "${formatTag(entry.tag)}".`, { cause })
      }

      if (inflated.byteLength !== entry.origLength) {
        throw new Error(
          `WOFF table "${formatTag(entry.tag)}" decompressed to ${inflated.byteLength} bytes; expected ${entry.origLength}.`,
        )
      }
      return inflated
    }),
  )

  const sfnt = new Uint8Array(totalSize)
  const outView = new DataView(sfnt.buffer)

  const entrySelector = 31 - Math.clz32(numTables)
  const searchRange = (1 << entrySelector) * 16
  const rangeShift = numTables * 16 - searchRange

  outView.setUint32(0, flavor, false)
  outView.setUint16(4, numTables, false)
  outView.setUint16(6, searchRange, false)
  outView.setUint16(8, entrySelector, false)
  outView.setUint16(10, rangeShift, false)

  let dataOffset = sfntDirectoryEnd
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]
    const data = tables[i]
    if (!entry || !data) {
      throw new Error('Internal WOFF decode error: table count mismatch.')
    }

    const dirOffset = SFNT_HEADER_SIZE + i * SFNT_ENTRY_SIZE
    outView.setUint32(dirOffset, entry.tag, false)
    outView.setUint32(dirOffset + 4, entry.origChecksum, false)
    outView.setUint32(dirOffset + 8, dataOffset, false)
    outView.setUint32(dirOffset + 12, entry.origLength, false)

    sfnt.set(data, dataOffset)
    dataOffset += pad4(entry.origLength)
  }

  return sfnt
}
