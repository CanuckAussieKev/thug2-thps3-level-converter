// NOT ORIGINAL (round C4MUSIC) - an MPEG-1 Layer III (MP3) decoder, for THPS3's music (thps3_music.ts: its .mus files
// are MP3s behind a 4 KB header). Written from the standard (ISO/IEC 11172-3); its tables are in mp3_tables.ts.
//
// Only what THPS3's songs use and the standard's MPEG-1 Layer III has: 32, 44.1 and 48 kHz, mono or stereo (plain,
// joint: mid/side and intensity), long, short and mixed blocks, the bit reservoir. MPEG-2 / 2.5 and the other layers
// are refused (Mp3Error). Decoding is floating point; the output is each channel's samples in -1..1 (a mono file gives
// one channel).

import {
    HUFFMAN,
    LINBITS,
    LONG_BAND_WIDTHS,
    PRETAB,
    QUAD_A_CODES,
    QUAD_A_LENGTHS,
    SHORT_BAND_WIDTHS,
    SLEN,
    SYNTHESIS_WINDOW,
} from "./mp3_tables.ts";

export class Mp3Error extends Error {}

export interface Mp3Audio {
    rate: number;
    channels: Float32Array[]; // one array per channel
    frames: number; // the frames decoded (1152 samples each)
}

const BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]; // kbit/s, MPEG-1 Layer III
const RATES = [44100, 48000, 32000];
const GRANULE = 576;
const SUBBANDS = 32;
const SLOTS = 18; // the samples of a subband in a granule

// The decoding tables of each Huffman table: a binary tree as an array of nodes (a node's two children at 2n and
// 2n + 1; a leaf holds -1 - (x * 16 + y)).
interface HuffmanTree {
    nodes: Int32Array;
}

function buildTree(entries: readonly { length: number; code: number; value: number }[]): HuffmanTree {
    const nodes: number[] = [0, 0];
    for (const { length, code, value } of entries) {
        let node = 0;
        for (let bit = length - 1; bit >= 0; bit--) {
            const slot = node * 2 + ((code >> bit) & 1);
            if (bit === 0) {
                if (nodes[slot] !== 0) throw new Mp3Error("a Huffman table's codes overlap");
                nodes[slot] = -1 - value;
            } else {
                if (nodes[slot] === 0) {
                    nodes[slot] = nodes.length / 2;
                    nodes.push(0, 0);
                } else if (nodes[slot]! < 0) {
                    throw new Mp3Error("a Huffman table's codes overlap");
                }
                node = nodes[slot]!;
            }
        }
    }
    return { nodes: Int32Array.from(nodes) };
}

// The big-value tables by number (null: the standard's unused 0, 4 and 14 - 0 is "all zero"), and the count1 tables.
const TREES: (HuffmanTree | null)[] = (() => {
    const byNumber = new Map<number, HuffmanTree>();
    for (const [table, size, lengths, codes] of HUFFMAN) {
        const entries = [];
        for (let i = 0; i < size * size; i++) {
            const x = Math.floor(i / size);
            const y = i % size;
            entries.push({ length: parseInt(lengths[i]!, 36), code: codes[i]!, value: x * 16 + y });
        }
        byNumber.set(table, buildTree(entries));
    }
    const out: (HuffmanTree | null)[] = [];
    for (let table = 0; table < 32; table++) {
        const source = table >= 24 ? 24 : table >= 16 ? 16 : table;
        out.push(byNumber.get(source) ?? null);
    }
    return out;
})();
const QUAD_A = buildTree(QUAD_A_LENGTHS.map((length, value) => ({ length, code: QUAD_A_CODES[value]!, value })));

// The scale factor bands' first lines (long: 23 bounds, short: 14) for each rate.
const bounds = (widths: readonly number[]): number[] => {
    const out = [0];
    for (const width of widths) out.push(out[out.length - 1]! + width);
    return out;
};
const LONG_BOUNDS = LONG_BAND_WIDTHS.map(bounds);
const SHORT_BOUNDS = SHORT_BAND_WIDTHS.map(bounds);

// The full synthesis window D[0..511], as a fraction.
const WINDOW: Float64Array = (() => {
    const d = new Float64Array(512);
    for (let i = 0; i <= 256; i++) {
        const v = SYNTHESIS_WINDOW[i]! / 65536;
        d[i] = v;
        if (i !== 0) d[512 - i] = i % 64 === 0 ? v : -v;
    }
    return d;
})();

// The synthesis' matrixing cosines N[i][k] = cos((16 + i)(2k + 1)pi / 64).
const MATRIX: Float64Array = (() => {
    const n = new Float64Array(64 * 32);
    for (let i = 0; i < 64; i++) {
        for (let k = 0; k < 32; k++) n[i * 32 + k] = Math.cos(((16 + i) * (2 * k + 1) * Math.PI) / 64);
    }
    return n;
})();

// The IMDCT's cosines: 36-point (long) and 12-point (short).
const COS_LONG: Float64Array = (() => {
    const c = new Float64Array(36 * 18);
    for (let i = 0; i < 36; i++) {
        for (let k = 0; k < 18; k++) c[i * 18 + k] = Math.cos((Math.PI / 72) * (2 * i + 1 + 18) * (2 * k + 1));
    }
    return c;
})();
const COS_SHORT: Float64Array = (() => {
    const c = new Float64Array(12 * 6);
    for (let i = 0; i < 12; i++) {
        for (let k = 0; k < 6; k++) c[i * 6 + k] = Math.cos((Math.PI / 24) * (2 * i + 1 + 6) * (2 * k + 1));
    }
    return c;
})();

// The windows of the four block types (2: one short window of 12).
const WINDOWS: Float64Array[] = (() => {
    const sine36 = (i: number): number => Math.sin((Math.PI / 36) * (i + 0.5));
    const sine12 = (i: number): number => Math.sin((Math.PI / 12) * (i + 0.5));
    const w0 = new Float64Array(36);
    const w1 = new Float64Array(36);
    const w3 = new Float64Array(36);
    for (let i = 0; i < 36; i++) {
        w0[i] = sine36(i);
        w1[i] = i < 18 ? sine36(i) : i < 24 ? 1 : i < 30 ? sine12(i - 18) : 0;
        w3[i] = i < 6 ? 0 : i < 12 ? sine12(i - 6) : i < 18 ? 1 : sine36(i);
    }
    const w2 = new Float64Array(12);
    for (let i = 0; i < 12; i++) w2[i] = sine12(i);
    return [w0, w1, w2, w3];
})();

// The alias reduction butterflies' coefficients.
const ALIAS_C = [-0.6, -0.535, -0.33, -0.185, -0.095, -0.041, -0.0142, -0.0037];
const ALIAS_CS = ALIAS_C.map((c) => 1 / Math.sqrt(1 + c * c));
const ALIAS_CA = ALIAS_C.map((c) => c / Math.sqrt(1 + c * c));

// x^(4/3) of the Huffman values (up to 8191 + 15: 15 with 13 linbits).
const POW43: Float64Array = (() => {
    const p = new Float64Array(8207);
    for (let i = 0; i < p.length; i++) p[i] = i ** (4 / 3);
    return p;
})();

// Reads bits, first bit highest.
class BitReader {
    private bit = 0;
    private readonly data: Uint8Array;
    constructor(data: Uint8Array, start = 0) {
        this.data = data;
        this.bit = start * 8;
    }
    get position(): number {
        return this.bit;
    }
    set position(value: number) {
        this.bit = value;
    }
    read(count: number): number {
        let value = 0;
        for (let i = 0; i < count; i++) {
            const byte = this.data[this.bit >> 3] ?? 0;
            value = (value << 1) | ((byte >> (7 - (this.bit & 7))) & 1);
            this.bit++;
        }
        return value >>> 0;
    }
    one(): number {
        const byte = this.data[this.bit >> 3] ?? 0;
        const value = (byte >> (7 - (this.bit & 7))) & 1;
        this.bit++;
        return value;
    }
    decode(tree: HuffmanTree): number {
        let node = 0;
        for (;;) {
            const next = tree.nodes[node * 2 + this.one()]!;
            if (next < 0) return -1 - next;
            if (next === 0) throw new Mp3Error("an invalid Huffman code");
            node = next;
        }
    }
}

interface Granule {
    part23: number;
    bigValues: number;
    globalGain: number;
    scalefacCompress: number;
    blockType: number; // 0 normal, 1 start, 2 short, 3 stop
    mixed: boolean;
    tables: number[];
    subblockGain: number[];
    region0: number; // the first lines of regions 1 and 2
    region1: number;
    preflag: number;
    scalefacScale: number;
    count1Table: number;
}

interface Header {
    rate: number;
    rateIndex: number;
    channels: number;
    modeExtension: number;
    jointStereo: boolean;
    size: number; // the frame's bytes
    crc: boolean;
}

function readHeader(data: Uint8Array, at: number): Header | null {
    if (at + 4 > data.length) return null;
    const b1 = data[at + 1]!;
    const b2 = data[at + 2]!;
    const b3 = data[at + 3]!;
    if (data[at] !== 0xff || (b1 & 0xe0) !== 0xe0) return null;
    const version = (b1 >> 3) & 3;
    const layer = (b1 >> 1) & 3;
    const bitrateIndex = b2 >> 4;
    const rateIndex = (b2 >> 2) & 3;
    if (version !== 3 || layer !== 1) throw new Mp3Error("not MPEG-1 Layer III (only that is decoded)");
    if (bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null;
    const rate = RATES[rateIndex]!;
    const padding = (b2 >> 1) & 1;
    const mode = b3 >> 6;
    return {
        rate,
        rateIndex,
        channels: mode === 3 ? 1 : 2,
        modeExtension: (b3 >> 4) & 3,
        jointStereo: mode === 1,
        size: Math.floor((144000 * BITRATES[bitrateIndex]!) / rate) + padding,
        crc: (b1 & 1) === 0,
    };
}

// Where the next frame starts at or after `at` (its header, and the one after it, valid), -1 if none.
function findFrame(data: Uint8Array, at: number): number {
    for (let i = at; i + 4 <= data.length; i++) {
        if (data[i] !== 0xff) continue;
        const header = readHeader(data, i);
        if (header === null) continue;
        const next = i + header.size;
        if (next + 4 > data.length || readHeader(data, next) !== null) return i;
    }
    return -1;
}

// One channel's state between granules: the IMDCT's overlap and the synthesis' V buffer.
class ChannelState {
    readonly overlap = new Float64Array(SUBBANDS * SLOTS);
    readonly v = new Float64Array(1024);
    vOffset = 0;
}

// Decodes a whole MP3 (ID3v2 tags and anything before the first frame skipped).
export function decodeMp3(data: Uint8Array): Mp3Audio {
    let at = findFrame(data, 0);
    if (at < 0) throw new Mp3Error("no MPEG audio frame found");
    const first = readHeader(data, at)!;
    const channels = first.channels;
    const rate = first.rate;
    const states = Array.from({ length: channels }, () => new ChannelState());
    const output: Float32Array[] = [];
    const chunks: Float32Array[][] = Array.from({ length: channels }, () => []);
    let reservoir = new Uint8Array(0);
    let frames = 0;
    const scalefacs = Array.from({ length: channels }, () => ({ long: new Int32Array(22), short: new Int32Array(39) }));
    const xr = Array.from({ length: channels }, () => new Float64Array(GRANULE));
    while (at >= 0 && at + 4 <= data.length) {
        const header = readHeader(data, at);
        if (header === null) {
            at = findFrame(data, at + 1);
            continue;
        }
        if (header.channels !== channels || header.rate !== rate) throw new Mp3Error("the frames' format changes");
        if (at + header.size > data.length) break;
        const side = new BitReader(data, at + 4 + (header.crc ? 2 : 0));
        const mainDataBegin = side.read(9);
        side.read(channels === 1 ? 5 : 3);
        const scfsi = Array.from({ length: channels }, () => [side.one(), side.one(), side.one(), side.one()]);
        const granules: Granule[][] = [];
        for (let gr = 0; gr < 2; gr++) {
            const row: Granule[] = [];
            for (let ch = 0; ch < channels; ch++) {
                const part23 = side.read(12);
                const bigValues = Math.min(side.read(9), 288);
                const globalGain = side.read(8);
                const scalefacCompress = side.read(4);
                const windowSwitching = side.one() === 1;
                let blockType = 0;
                let mixed = false;
                const tables = [0, 0, 0];
                const subblockGain = [0, 0, 0];
                let region0: number;
                let region1: number;
                const bounds = LONG_BOUNDS[header.rateIndex]!;
                if (windowSwitching) {
                    blockType = side.read(2);
                    mixed = side.one() === 1;
                    tables[0] = side.read(5);
                    tables[1] = side.read(5);
                    for (let w = 0; w < 3; w++) subblockGain[w] = side.read(3);
                    region0 = blockType === 2 && !mixed ? SHORT_BOUNDS[header.rateIndex]![3]! * 3 : bounds[8]!;
                    region1 = GRANULE;
                } else {
                    for (let r = 0; r < 3; r++) tables[r] = side.read(5);
                    const r0 = side.read(4);
                    const r1 = side.read(3);
                    region0 = bounds[Math.min(r0 + 1, 22)]!;
                    region1 = bounds[Math.min(r0 + r1 + 2, 22)]!;
                }
                row.push({
                    part23,
                    bigValues,
                    globalGain,
                    scalefacCompress,
                    blockType,
                    mixed,
                    tables,
                    subblockGain,
                    region0,
                    region1,
                    preflag: side.one(),
                    scalefacScale: side.one(),
                    count1Table: side.one(),
                });
            }
            granules.push(row);
        }
        // The main data: the reservoir's last mainDataBegin bytes, then this frame's.
        const sideBytes = channels === 1 ? 17 : 32;
        const mainStart = at + 4 + (header.crc ? 2 : 0) + sideBytes;
        const frameMain = data.subarray(mainStart, at + header.size);
        const usable = mainDataBegin <= reservoir.length;
        const main = new Uint8Array(mainDataBegin + frameMain.length);
        if (usable) main.set(reservoir.subarray(reservoir.length - mainDataBegin), 0);
        main.set(frameMain, mainDataBegin);
        const keep = Math.min(main.length, 511);
        reservoir = main.slice(main.length - keep);
        at += header.size;
        if (!usable) continue; // (a frame whose reservoir isn't there: the stream's first frames after a cut)
        const bits = new BitReader(main, 0);
        const pcm = Array.from({ length: channels }, () => new Float32Array(GRANULE * 2));
        for (let gr = 0; gr < 2; gr++) {
            for (let ch = 0; ch < channels; ch++) {
                const g = granules[gr]![ch]!;
                const start = bits.position;
                readScalefactors(bits, g, scalefacs[ch]!, scfsi[ch]!, gr);
                readHuffman(bits, g, start + g.part23, xr[ch]!);
                bits.position = start + g.part23;
            }
            for (let ch = 0; ch < channels; ch++) {
                requantize(granules[gr]![ch]!, scalefacs[ch]!, xr[ch]!, header.rateIndex);
            }
            if (channels === 2 && header.jointStereo) {
                stereo(header, granules[gr]!, scalefacs[1]!, xr);
            }
            for (let ch = 0; ch < channels; ch++) {
                const g = granules[gr]![ch]!;
                const lines = reorder(g, xr[ch]!, header.rateIndex);
                antialias(g, lines);
                const subbands = hybrid(g, lines, states[ch]!.overlap);
                synthesize(subbands, states[ch]!, pcm[ch]!, gr * GRANULE);
            }
        }
        for (let ch = 0; ch < channels; ch++) chunks[ch]!.push(pcm[ch]!);
        frames++;
    }
    for (let ch = 0; ch < channels; ch++) {
        const all = new Float32Array(frames * GRANULE * 2);
        let offset = 0;
        for (const chunk of chunks[ch]!) {
            all.set(chunk, offset);
            offset += chunk.length;
        }
        output.push(all.subarray(0, offset));
    }
    return { rate, channels: output, frames };
}

interface Scalefactors {
    long: Int32Array; // 22 bands
    short: Int32Array; // 13 bands x 3 windows (band * 3 + window)
}

function readScalefactors(bits: BitReader, g: Granule, sf: Scalefactors, scfsi: number[], gr: number): void {
    const [slen1, slen2] = SLEN[g.scalefacCompress]!;
    if (g.blockType === 2) {
        let band = 0;
        if (g.mixed) {
            for (; band < 8; band++) sf.long[band] = bits.read(slen1);
            for (let sfb = 3; sfb < 6; sfb++) for (let w = 0; w < 3; w++) sf.short[sfb * 3 + w] = bits.read(slen1);
        } else {
            for (let sfb = 0; sfb < 6; sfb++) for (let w = 0; w < 3; w++) sf.short[sfb * 3 + w] = bits.read(slen1);
        }
        for (let sfb = 6; sfb < 12; sfb++) for (let w = 0; w < 3; w++) sf.short[sfb * 3 + w] = bits.read(slen2);
        for (let w = 0; w < 3; w++) sf.short[36 + w] = 0;
        return;
    }
    const groups = [
        [0, 6],
        [6, 11],
        [11, 16],
        [16, 21],
    ] as const;
    for (let group = 0; group < 4; group++) {
        const [from, to] = groups[group]!;
        if (gr === 1 && scfsi[group] === 1) continue; // (granule 0's kept)
        const length = group < 2 ? slen1 : slen2;
        for (let band = from; band < to; band++) sf.long[band] = bits.read(length);
    }
    sf.long[21] = 0;
}

// The granule's quantized lines (signed integers, in the bitstream's order) into `xr` (the lines not coded zero).
function readHuffman(bits: BitReader, g: Granule, end: number, xr: Float64Array): void {
    xr.fill(0);
    const big = g.bigValues * 2;
    let i = 0;
    for (; i < big; i += 2) {
        const table = i < g.region0 ? g.tables[0]! : i < g.region1 ? g.tables[1]! : g.tables[2]!;
        const tree = TREES[table];
        if (tree === null || tree === undefined) {
            xr[i] = 0;
            xr[i + 1] = 0;
            continue;
        }
        const value = bits.decode(tree);
        let x = value >> 4;
        let y = value & 15;
        const linbits = LINBITS[table]!;
        if (linbits > 0 && x === 15) x += bits.read(linbits);
        if (x !== 0 && bits.one() === 1) x = -x;
        if (linbits > 0 && y === 15) y += bits.read(linbits);
        if (y !== 0 && bits.one() === 1) y = -y;
        xr[i] = x;
        xr[i + 1] = y;
    }
    // count1: quadruples of -1, 0, 1 until the granule's bits end
    while (i + 4 <= GRANULE && bits.position < end) {
        const before = bits.position;
        const value = g.count1Table === 1 ? 15 - bits.read(4) : bits.decode(QUAD_A);
        const quad = [(value >> 3) & 1, (value >> 2) & 1, (value >> 1) & 1, value & 1];
        for (let k = 0; k < 4; k++) if (quad[k] !== 0 && bits.one() === 1) quad[k] = -1;
        if (bits.position > end) {
            bits.position = before; // (a quadruple running past the granule's bits isn't one)
            break;
        }
        for (let k = 0; k < 4; k++) xr[i + k] = quad[k]!;
        i += 4;
    }
}

function requantize(g: Granule, sf: Scalefactors, xr: Float64Array, rateIndex: number): void {
    const global = 2 ** (0.25 * (g.globalGain - 210));
    const multiplier = 0.5 * (1 + g.scalefacScale);
    const longBounds = LONG_BOUNDS[rateIndex]!;
    const shortBounds = SHORT_BOUNDS[rateIndex]!;
    const value = (i: number, scale: number): void => {
        const q = xr[i]!;
        if (q === 0) return;
        const magnitude = POW43[Math.abs(q)]! * scale;
        xr[i] = q < 0 ? -magnitude : magnitude;
    };
    const longLines = g.blockType === 2 ? (g.mixed ? longBounds[8]! : 0) : GRANULE;
    for (let band = 0; band < 22 && longBounds[band]! < longLines; band++) {
        const scale = global * 2 ** -(multiplier * (sf.long[band]! + g.preflag * PRETAB[band]!));
        for (let i = longBounds[band]!; i < Math.min(longBounds[band + 1]!, longLines); i++) value(i, scale);
    }
    if (g.blockType !== 2) return;
    for (let band = g.mixed ? 3 : 0; band < 13; band++) {
        const width = shortBounds[band + 1]! - shortBounds[band]!;
        for (let w = 0; w < 3; w++) {
            const scale =
                2 ** (0.25 * (g.globalGain - 210 - 8 * g.subblockGain[w]!)) *
                2 ** -(multiplier * sf.short[band * 3 + w]!);
            const from = shortBounds[band]! * 3 + w * width;
            for (let i = from; i < from + width; i++) value(i, scale);
        }
    }
}

// Joint stereo (both channels in the bitstream's order): intensity stereo above the right channel's last non-zero
// band, mid/side below it.
function stereo(header: Header, gs: Granule[], right: Scalefactors, xr: Float64Array[]): void {
    const ms = (header.modeExtension & 2) !== 0;
    const intensity = (header.modeExtension & 1) !== 0;
    const l = xr[0]!;
    const r = xr[1]!;
    const g = gs[1]!;
    const longBounds = LONG_BOUNDS[header.rateIndex]!;
    const shortBounds = SHORT_BOUNDS[header.rateIndex]!;
    const isLine = new Uint8Array(GRANULE); // the lines intensity stereo makes (not mid/side)
    if (intensity) {
        const apply = (from: number, to: number, position: number): void => {
            if (position === 7) return; // (no intensity position: the lines stay as they are)
            const ratio = Math.tan((position * Math.PI) / 12);
            const left = ratio / (1 + ratio);
            const rightShare = 1 / (1 + ratio);
            for (let i = from; i < to; i++) {
                const v = l[i]!;
                l[i] = v * left;
                r[i] = v * rightShare;
                isLine[i] = 1;
            }
        };
        if (g.blockType === 2) {
            // per window: from the band after the right channel's last non-zero one in that window
            const firstShort = g.mixed ? 3 : 0;
            let anyShortNonZero = false;
            for (let w = 0; w < 3; w++) {
                let last = -1;
                for (let band = firstShort; band < 13; band++) {
                    const width = shortBounds[band + 1]! - shortBounds[band]!;
                    const from = shortBounds[band]! * 3 + w * width;
                    for (let i = from; i < from + width; i++) if (r[i] !== 0) last = band;
                }
                if (last >= firstShort) anyShortNonZero = true;
                for (let band = Math.max(last + 1, firstShort); band < 13; band++) {
                    const width = shortBounds[band + 1]! - shortBounds[band]!;
                    const from = shortBounds[band]! * 3 + w * width;
                    const position = band < 12 ? right.short[band * 3 + w]! : right.short[11 * 3 + w]!;
                    apply(from, from + width, position);
                }
            }
            if (g.mixed && !anyShortNonZero) {
                let last = -1;
                for (let band = 0; band < 8; band++) {
                    for (let i = longBounds[band]!; i < longBounds[band + 1]!; i++) if (r[i] !== 0) last = band;
                }
                for (let band = last + 1; band < 8; band++) {
                    apply(longBounds[band]!, longBounds[band + 1]!, right.long[band]!);
                }
            }
        } else {
            let lastLine = -1;
            for (let i = GRANULE - 1; i >= 0; i--) {
                if (r[i] !== 0) {
                    lastLine = i;
                    break;
                }
            }
            let band = 0;
            while (band < 22 && longBounds[band + 1]! <= lastLine) band++;
            if (lastLine >= 0) band++;
            for (; band < 22; band++) {
                const position = band < 21 ? right.long[band]! : right.long[20]!;
                apply(longBounds[band]!, longBounds[band + 1]!, position);
            }
        }
    }
    if (ms) {
        for (let i = 0; i < GRANULE; i++) {
            if (isLine[i]) continue;
            const m = l[i]!;
            const s = r[i]!;
            l[i] = (m + s) * Math.SQRT1_2;
            r[i] = (m - s) * Math.SQRT1_2;
        }
    }
}

// The lines in subband order: short blocks' windows interleaved (line * 3 + window), the rest as they are.
function reorder(g: Granule, xr: Float64Array, rateIndex: number): Float64Array {
    const out = new Float64Array(GRANULE);
    if (g.blockType !== 2) {
        out.set(xr);
        return out;
    }
    const shortBounds = SHORT_BOUNDS[rateIndex]!;
    let firstBand = 0;
    if (g.mixed) {
        const longLines = LONG_BOUNDS[rateIndex]![8]!;
        out.set(xr.subarray(0, longLines));
        firstBand = 3;
    }
    for (let band = firstBand; band < 13; band++) {
        const start = shortBounds[band]!;
        const width = shortBounds[band + 1]! - start;
        for (let w = 0; w < 3; w++) {
            for (let k = 0; k < width; k++) out[(start + k) * 3 + w] = xr[start * 3 + w * width + k]!;
        }
    }
    return out;
}

function antialias(g: Granule, lines: Float64Array): void {
    if (g.blockType === 2 && !g.mixed) return;
    const lastBoundary = g.blockType === 2 ? 1 : SUBBANDS - 1;
    for (let sb = 1; sb <= lastBoundary; sb++) {
        for (let i = 0; i < 8; i++) {
            const lo = sb * 18 - 1 - i;
            const hi = sb * 18 + i;
            const a = lines[lo]!;
            const b = lines[hi]!;
            lines[lo] = a * ALIAS_CS[i]! - b * ALIAS_CA[i]!;
            lines[hi] = b * ALIAS_CS[i]! + a * ALIAS_CA[i]!;
        }
    }
}

// The IMDCT, windowing and overlap of each subband, with the odd subbands' frequency inversion: the subbands' samples
// (subband * 18 + slot).
function hybrid(g: Granule, lines: Float64Array, overlap: Float64Array): Float64Array {
    const out = new Float64Array(GRANULE);
    const z = new Float64Array(36);
    for (let sb = 0; sb < SUBBANDS; sb++) {
        z.fill(0);
        const longBlock = g.blockType !== 2 || (g.mixed && sb < 2);
        if (longBlock) {
            const window = WINDOWS[g.blockType === 2 ? 0 : g.blockType]!;
            for (let i = 0; i < 36; i++) {
                let sum = 0;
                for (let k = 0; k < 18; k++) sum += lines[sb * 18 + k]! * COS_LONG[i * 18 + k]!;
                z[i] = sum * window[i]!;
            }
        } else {
            const window = WINDOWS[2]!;
            for (let w = 0; w < 3; w++) {
                for (let i = 0; i < 12; i++) {
                    let sum = 0;
                    for (let k = 0; k < 6; k++) sum += lines[sb * 18 + k * 3 + w]! * COS_SHORT[i * 6 + k]!;
                    z[6 + 6 * w + i] = z[6 + 6 * w + i]! + sum * window[i]!;
                }
            }
        }
        for (let i = 0; i < 18; i++) {
            let v = z[i]! + overlap[sb * 18 + i]!;
            if (sb % 2 === 1 && i % 2 === 1) v = -v;
            out[sb * 18 + i] = v;
            overlap[sb * 18 + i] = z[18 + i]!;
        }
    }
    return out;
}

// The polyphase synthesis: 18 slots of 32 subband samples into 576 samples at `pcm[offset...]`.
function synthesize(subbands: Float64Array, state: ChannelState, pcm: Float32Array, offset: number): void {
    const s = new Float64Array(32);
    for (let slot = 0; slot < SLOTS; slot++) {
        for (let k = 0; k < 32; k++) s[k] = subbands[k * 18 + slot]!;
        state.vOffset = (state.vOffset - 64) & 1023;
        const v = state.v;
        for (let i = 0; i < 64; i++) {
            let sum = 0;
            for (let k = 0; k < 32; k++) sum += MATRIX[i * 32 + k]! * s[k]!;
            v[(state.vOffset + i) & 1023] = sum;
        }
        for (let j = 0; j < 32; j++) {
            let sum = 0;
            for (let i = 0; i < 16; i++) {
                // U[i * 32 + j] = V[i * 64 + j] (i even) / V[i * 64 + 32 + j]... as the standard builds it from V:
                // U[i*64 + j] = V[i*128 + j], U[i*64 + 32 + j] = V[i*128 + 96 + j]
                const u =
                    i % 2 === 0
                        ? v[(state.vOffset + (i >> 1) * 128 + j) & 1023]!
                        : v[(state.vOffset + (i >> 1) * 128 + 96 + j) & 1023]!;
                sum += u * WINDOW[j + 32 * i]!;
            }
            pcm[offset + slot * 32 + j] = sum;
        }
    }
}
