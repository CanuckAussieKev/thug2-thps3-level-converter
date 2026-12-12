// NOT ORIGINAL (round C4MUSIC) - Bink audio files: the format THUG2 plays its music in (Data\streams\music\<checksum>.bik,
// the decomp's engine/audio/stream_play.cpp load_music_track; FFmpeg's Bink demuxer and Bink audio decoder play them).
// THPS4's music (.smo) already is one; THPS3's (MP3) is encoded into one here (thps3_music.ts).
//
// The files are Bink 1 ("BIKi") movies with a 4x4 picture that never changes and one sound track, as every music file
// of THUG2's and THPS4's is:
//   header (56 bytes): "BIKi", the file's size - 8, frames, the largest frame's bytes, frames, width 4, height 4,
//     frame rate 15 / 1, video flags 0, 1 sound track, the track's largest decoded size (the first frame's), its rate
//     (u16) and flags (u16: 0x1000 DCT, 0x2000 stereo, 0x4000 16-bit), its id 0;
//   the frame index: frames + 1 offsets (the next frame's start; bit 0 set on a key frame - the first);
//   each frame: u32 the sound packet's bytes, the sound packet, the picture (its bytes in VIDEO_KEY / VIDEO_DELTA -
//     the same in every such file: the picture is never decoded while the music plays, the player turns it off).
// The sound packet: u32 the bytes of 16-bit samples it decodes to, then blocks, each starting on a 32-bit boundary of
// the packet. The sound runs ahead of the pictures: the first frame carries about 0.75 s (PRELOAD_BLOCKS).
//
// Bink audio's DCT kind (the music's): each block holds FRAME samples of each channel (2048 at 44.1 / 48 kHz) and
// decodes to FRAME - FRAME / 16 of them - the last FRAME / 16 are faded into the next block's first ones. A block
// (bits read lowest first): 2 bits (unused), then per channel: the first two coefficients as floats (5 bits exponent,
// 23 bits mantissa, 1 bit sign), one 8-bit quantizer per band (the bands are the WMA critical frequencies'), then the
// other coefficients in runs: a run of 8 - or with a leading 1 bit and a 4-bit length code, RUN_LENGTHS x 8 - with a
// 4-bit width; width 0 is a run of zeros, else each coefficient is `width` bits of magnitude and, when not zero, a sign
// bit. A coefficient is its magnitude times its band's quantizer (QUANT_STEP), the block the DCT-III of them.

export class BinkAudioError extends Error {}

export const FPS = 15;
export const FLAG_DCT = 0x1000;
export const FLAG_STEREO = 0x2000;
export const FLAG_16BIT = 0x4000;
export const PRELOAD_BLOCKS = 18; // (THUG2's 44.1 kHz music files: 18 blocks of 1920 in the first frame - 0.78 s)
const RUN_LENGTHS = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 32, 64];
const CRITICAL_FREQUENCIES = [
    100, 200, 300, 400, 510, 630, 770, 920, 1080, 1270, 1480, 1720, 2000, 2320, 2700, 3150, 3700, 4400, 5300, 6400,
    7700, 9500, 12000, 15500, 24500,
];
const QUANT_STEP = 0.15289164787221954; // (the quantizers grow by e^0.1529 - 0.664 dB - a step; 96 of them)
const HEADER_BYTES = 56;

// The picture of every frame (bytes as hex): the key frame's and the others'.
const VIDEO_KEY = Buffer.from(
    "20000000000000000000000000000010000310c000000000000000000000000000000000000000000000001000031040040000000000000000000000000000000000000000000010000310400400000000000000000000000",
    "hex",
);
const VIDEO_DELTA = Buffer.from(
    "1c000000000000000000000000000010400000000000000000000000000000000000000000000010400000000000000000000000000000000000000000000010400000000000000000000000",
    "hex",
);

export interface BinkAudioHeader {
    revision: string;
    frames: number;
    rate: number;
    channels: number;
    dct: boolean;
    fps: number; // frames per second (num / den)
}

export function readHeader(data: Uint8Array): BinkAudioHeader {
    const view = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    if (view.length < HEADER_BYTES || view.toString("latin1", 0, 3) !== "BIK")
        throw new BinkAudioError("not a Bink file");
    const tracks = view.readUInt32LE(40);
    if (tracks !== 1) throw new BinkAudioError(`${tracks} sound tracks (one expected)`);
    const flags = view.readUInt16LE(50);
    return {
        revision: view.toString("latin1", 0, 4),
        frames: view.readUInt32LE(8),
        rate: view.readUInt16LE(48),
        channels: flags & FLAG_STEREO ? 2 : 1,
        dct: (flags & FLAG_DCT) !== 0,
        fps: view.readUInt32LE(28) / view.readUInt32LE(32),
    };
}

// The transform's layout for a rate: FRAME samples a block, the overlap, the bands' first coefficients.
interface Layout {
    frame: number;
    overlap: number;
    block: number; // the samples a block decodes to
    bands: number[]; // num_bands + 1 bounds
    root: number;
}

function layout(rate: number): Layout {
    const bits = rate < 22050 ? 9 : rate < 44100 ? 10 : 11;
    const frame = 1 << bits;
    const half = Math.floor((rate + 1) / 2);
    let count = 1;
    for (; count < 25; count++) if (half <= CRITICAL_FREQUENCIES[count - 1]!) break;
    const bands = [2];
    for (let i = 1; i < count; i++) bands.push(Math.floor((CRITICAL_FREQUENCIES[i - 1]! * frame) / half) & ~1);
    bands.push(frame);
    return { frame, overlap: frame / 16, block: frame - frame / 16, bands, root: frame / (Math.sqrt(frame) * 32768) };
}

const quantizer = (root: number, index: number): number => Math.fround(Math.exp(index * QUANT_STEP)) * root;

// --- The transform ---------------------------------------------------------------------------------------------------

// An in-place radix-2 FFT of re / im (length a power of two); `inverse` without the 1/N.
function fft(re: Float64Array, im: Float64Array, inverse: boolean): void {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) {
            [re[i], re[j]] = [re[j]!, re[i]!];
            [im[i], im[j]] = [im[j]!, im[i]!];
        }
    }
    for (let size = 2; size <= n; size <<= 1) {
        const angle = ((inverse ? 2 : -2) * Math.PI) / size;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        for (let start = 0; start < n; start += size) {
            let cr = 1;
            let ci = 0;
            for (let k = 0; k < size / 2; k++) {
                const a = start + k;
                const b = a + size / 2;
                const tr = re[b]! * cr - im[b]! * ci;
                const ti = re[b]! * ci + im[b]! * cr;
                re[b] = re[a]! - tr;
                im[b] = im[a]! - ti;
                re[a] = re[a]! + tr;
                im[a] = im[a]! + ti;
                const next = cr * wr - ci * wi;
                ci = cr * wi + ci * wr;
                cr = next;
            }
        }
    }
}

// DCT-II: X[k] = sum x[n] cos(pi k (2n + 1) / 2N).
export function dct2(x: Float64Array): Float64Array {
    const n = x.length;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n / 2; i++) {
        re[i] = x[2 * i]!;
        re[n - 1 - i] = x[2 * i + 1]!;
    }
    fft(re, im, false);
    const out = new Float64Array(n);
    for (let k = 0; k < n; k++) {
        const a = (-Math.PI * k) / (2 * n);
        out[k] = re[k]! * Math.cos(a) - im[k]! * Math.sin(a);
    }
    return out;
}

// DCT-III: y[n] = X[0] + sum(k >= 1) X[k] cos(pi k (2n + 1) / 2N) (dct2's inverse times N / 2, the first coefficient
// counted twice - Bink's DC; the decoder's output is 2 / N of it).
export function dct3(coefficients: Float64Array): Float64Array {
    const n = coefficients.length;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let k = 0; k < n; k++) {
        const xk = k === 0 ? 2 * coefficients[0]! : coefficients[k]!;
        const xnk = k === 0 ? 0 : coefficients[n - k]!;
        const a = (Math.PI * k) / (2 * n);
        // (xk - i xnk) * e^(i a)
        re[k] = xk * Math.cos(a) + xnk * Math.sin(a);
        im[k] = xk * Math.sin(a) - xnk * Math.cos(a);
    }
    fft(re, im, true);
    const out = new Float64Array(n);
    for (let i = 0; i < n / 2; i++) {
        out[2 * i] = re[i]! / 2;
        out[2 * i + 1] = re[n - 1 - i]! / 2;
    }
    return out;
}

// --- Bits ---------------------------------------------------------------------------------------------------------------

class BitWriter {
    private bytes: number[] = [];
    private current = 0;
    private used = 0;
    write(value: number, count: number): void {
        for (let i = 0; i < count; i++) {
            this.current |= ((value >>> i) & 1) << this.used;
            if (++this.used === 8) {
                this.bytes.push(this.current);
                this.current = 0;
                this.used = 0;
            }
        }
    }
    get bits(): number {
        return this.bytes.length * 8 + this.used;
    }
    align32(): void {
        while (this.bits % 32 !== 0) this.write(0, 1);
    }
    take(): Buffer {
        if (this.used) throw new BinkAudioError("unaligned");
        return Buffer.from(this.bytes);
    }
}

class BitReader {
    position = 0;
    private readonly data: Uint8Array;
    constructor(data: Uint8Array) {
        this.data = data;
    }
    get left(): number {
        return this.data.length * 8 - this.position;
    }
    read(count: number): number {
        let value = 0;
        for (let i = 0; i < count; i++) {
            const byte = this.data[this.position >> 3] ?? 0;
            value += ((byte >> (this.position & 7)) & 1) * 2 ** i;
            this.position++;
        }
        return value;
    }
    align32(): void {
        this.position = (this.position + 31) & ~31;
    }
}

function readFloat(bits: BitReader): number {
    const power = bits.read(5);
    const value = bits.read(23) * 2 ** (power - 23);
    return bits.read(1) ? -value : value;
}

// The float coded as the decoder reads it (the nearest one: 23 bits of mantissa).
function writeFloat(bits: BitWriter, value: number): void {
    const magnitude = Math.abs(value);
    let power = 0;
    let mantissa = Math.round(magnitude * 2 ** (23 - power));
    while (mantissa >= 2 ** 23 && power < 31) {
        power++;
        mantissa = Math.round(magnitude * 2 ** (23 - power));
    }
    mantissa = Math.min(mantissa, 2 ** 23 - 1);
    bits.write(power, 5);
    bits.write(mantissa, 23);
    bits.write(value < 0 ? 1 : 0, 1);
}

// --- Decoding (the tests' and the checks' reference: FFmpeg's decoder does the same) -----------------------------------

export interface PcmAudio {
    rate: number;
    channels: Float32Array[];
}

function decodeBlock(bits: BitReader, l: Layout, channels: number): Float64Array[] {
    bits.read(2);
    const out: Float64Array[] = [];
    for (let ch = 0; ch < channels; ch++) {
        const c = new Float64Array(l.frame);
        c[0] = readFloat(bits) * l.root;
        c[1] = readFloat(bits) * l.root;
        const count = l.bands.length - 1;
        const quant: number[] = [];
        for (let b = 0; b < count; b++) quant.push(quantizer(l.root, Math.min(bits.read(8), 95)));
        let k = 0;
        let q = quant[0]!;
        let i = 2;
        while (i < l.frame) {
            let j = i + 8;
            if (bits.read(1)) j = i + RUN_LENGTHS[bits.read(4)]! * 8;
            j = Math.min(j, l.frame);
            const width = bits.read(4);
            if (width === 0) {
                i = j;
                while (l.bands[k]! < i) q = quant[k++]!;
            } else {
                for (; i < j; i++) {
                    if (l.bands[k] === i) q = quant[k++]!;
                    const magnitude = bits.read(width);
                    if (magnitude) c[i] = bits.read(1) ? -q * magnitude : q * magnitude;
                }
            }
        }
        // (FFmpeg's DCT-III: 2 / N of dct3's sum)
        const y = dct3(c);
        for (let n = 0; n < l.frame; n++) y[n] = (y[n]! * 2) / l.frame;
        out.push(y);
    }
    return out;
}

export function decode(data: Uint8Array): PcmAudio {
    const header = readHeader(data);
    if (!header.dct) throw new BinkAudioError("not Bink audio's DCT kind");
    const view = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const l = layout(header.rate);
    const index: number[] = [];
    for (let f = 0; f <= header.frames; f++) index.push(view.readUInt32LE(HEADER_BYTES + 4 * f) & ~1);
    const chunks: Float32Array[][] = Array.from({ length: header.channels }, () => []);
    let previous: Float64Array[] | null = null;
    for (let f = 0; f < header.frames; f++) {
        const at = index[f]!;
        const size = view.readUInt32LE(at);
        if (size < 4) continue;
        const bits = new BitReader(view.subarray(at + 4, at + 4 + size));
        bits.read(32);
        while (bits.left > 0) {
            const block = decodeBlock(bits, l, header.channels);
            for (let ch = 0; ch < header.channels; ch++) {
                const y = block[ch]!;
                if (previous) {
                    const count = l.overlap * header.channels;
                    for (let i = 0, j = ch; i < l.overlap; i++, j += header.channels) {
                        y[i] = (previous[ch]![i]! * (count - j) + y[i]! * j) / count;
                    }
                }
                chunks[ch]!.push(Float32Array.from(y.subarray(0, l.block)));
            }
            previous = block.map((y) => y.slice(l.frame - l.overlap));
            bits.align32();
        }
    }
    return { rate: header.rate, channels: chunks.map(concat) };
}

function concat(parts: Float32Array[]): Float32Array {
    const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
}

// --- Encoding ------------------------------------------------------------------------------------------------------------

// The quality - how much quantization noise each band may get (a plain masking model, the way perceptual coders size it):
// a band's noise stays MASK_SNR_DB under the loudest masking it gets - its own power, or a neighbour band's lowered by
// SPREAD_UP_DB a band towards the higher bands (SPREAD_DOWN_DB towards the lower) -, and never needs to be under the
// threshold of hearing (Terhardt's curve, full scale taken as 96 dB SPL). Bink's bands are the critical bands, so a
// band is about a bark. With THPS3's 96 kbit/s MP3s this comes out about 295 kbit/s, 25 dB signal to added noise in
// every band (measured on Ace of Spades: 21 dB at 250 kbit/s with 20, 18 dB at 230 with 18, 15 dB at 205 with 15;
// THUG2's own music files run about 130 kbit/s at 48 kHz - RAD's encoder is the better one). Lower it for smaller
// files if the ear can't tell.
export const MASK_SNR_DB = 24;
const SPREAD_UP_DB = 12;
const SPREAD_DOWN_DB = 25;
const FULL_SCALE_SPL = 96;

// The threshold of hearing at `hz` in dB under full scale.
function hearingThreshold(hz: number): number {
    const k = Math.max(hz, 20) / 1000;
    return 3.64 * k ** -0.8 - 6.5 * Math.exp(-0.6 * (k - 3.3) ** 2) + 1e-3 * k ** 4 - FULL_SCALE_SPL;
}

// Each band's quantizer index for a block's coefficients `c`.
function bandQuantizers(c: Float64Array, l: Layout, rate: number): number[] {
    const count = l.bands.length - 1;
    const power: number[] = [];
    const peak: number[] = [];
    for (let b = 0; b < count; b++) {
        let sum = 0;
        let top = 0;
        for (let i = l.bands[b]!; i < l.bands[b + 1]!; i++) {
            sum += c[i]! * c[i]!;
            top = Math.max(top, Math.abs(c[i]!));
        }
        power.push(sum / Math.max(1, l.bands[b + 1]! - l.bands[b]!));
        peak.push(top);
    }
    const indices: number[] = [];
    for (let b = 0; b < count; b++) {
        let mask = 0;
        for (let j = 0; j < count; j++) {
            const spread = j <= b ? (b - j) * SPREAD_UP_DB : (j - b) * SPREAD_DOWN_DB;
            mask = Math.max(mask, power[j]! * 10 ** (-(MASK_SNR_DB + spread) / 10));
        }
        // the threshold of hearing over the band (its quietest point), per coefficient: a full-scale sine's
        // coefficient power is N^2 / 8 (dct2 of a unit sine: N / 2 at its frequency), spread over the band's width
        const lowHz = (l.bands[b]! * rate) / (2 * l.frame);
        const highHz = (l.bands[b + 1]! * rate) / (2 * l.frame);
        let quietest = Infinity;
        for (let step = 0; step <= 8; step++)
            quietest = Math.min(quietest, hearingThreshold(lowHz + ((highHz - lowHz) * step) / 8));
        const width = Math.max(1, l.bands[b + 1]! - l.bands[b]!);
        const hearing = (((l.frame * l.frame) / 8) * 10 ** (quietest / 10)) / width;
        const noise = Math.max(mask, hearing); // the noise power a coefficient may get: q^2 / 12
        let index = Math.max(0, Math.min(95, Math.floor(Math.log(Math.sqrt(12 * noise) / l.root) / QUANT_STEP)));
        while (index < 95 && peak[b]! / quantizer(l.root, index) > 32767) index++;
        indices.push(index);
    }
    return indices;
}

// One channel's block of FRAME samples: its coefficients' bits.
function encodeChannel(bits: BitWriter, samples: Float64Array, l: Layout, rate: number): void {
    // The coefficients the decoder must get: its output is 2 / N dct3(c) = samples, so c = dct2(samples) (c[0] halved:
    // the decoder counts it twice).
    const c = dct2(samples);
    c[0] = c[0]! / 2;
    writeFloat(bits, c[0]! / l.root);
    writeFloat(bits, c[1]! / l.root);
    const count = l.bands.length - 1;
    const indices = bandQuantizers(c, l, rate);
    for (const index of indices) bits.write(index, 8);
    // the magnitudes, by the decoder's band walk
    const magnitude = new Int32Array(l.frame);
    let k = 0;
    let q = quantizer(l.root, indices[0]!);
    for (let i = 2; i < l.frame; i++) {
        while (k < count && l.bands[k]! <= i) q = quantizer(l.root, indices[k++]!);
        magnitude[i] = Math.min(32767, Math.round(Math.abs(c[i]!) / q)) * (c[i]! < 0 ? -1 : 1);
    }
    let i = 2;
    while (i < l.frame) {
        // a run of zeros (16 or more) in one go: the longest length code that fits it - or, when the zeros reach the
        // block's end, the shortest that gets there (the decoder stops a run at the end)
        let zeros = 0;
        while (i + zeros < l.frame && magnitude[i + zeros] === 0) zeros++;
        let code = -1;
        if (i + zeros >= l.frame) {
            code = RUN_LENGTHS.findIndex((run) => i + run * 8 >= l.frame);
            if (code < 0) code = RUN_LENGTHS.length - 1;
        } else {
            for (let r = RUN_LENGTHS.length - 1; r >= 0 && code < 0; r--) if (RUN_LENGTHS[r]! * 8 <= zeros) code = r;
        }
        if (code >= 0 && Math.min(RUN_LENGTHS[code]! * 8, l.frame - i) > 8) {
            bits.write(1, 1);
            bits.write(code, 4);
            bits.write(0, 4);
            i = Math.min(l.frame, i + RUN_LENGTHS[code]! * 8);
            continue;
        }
        const j = Math.min(i + 8, l.frame);
        let largest = 0;
        for (let n = i; n < j; n++) largest = Math.max(largest, Math.abs(magnitude[n]!));
        const width = largest === 0 ? 0 : 32 - Math.clz32(largest);
        bits.write(0, 1);
        bits.write(width, 4);
        if (width > 0) {
            for (let n = i; n < j; n++) {
                const m = magnitude[n]!;
                bits.write(Math.abs(m), width);
                if (m !== 0) bits.write(m < 0 ? 1 : 0, 1);
            }
        }
        i = j;
    }
}

// The blocks of a sound (each channel's samples, -1..1), each its bits (32-bit aligned).
function encodeBlocks(channels: readonly Float32Array[], l: Layout, rate: number): Buffer[] {
    const length = channels[0]!.length;
    const blocks: Buffer[] = [];
    const frame = new Float64Array(l.frame);
    for (let start = 0; start < length; start += l.block) {
        const bits = new BitWriter();
        bits.write(0, 2);
        for (const samples of channels) {
            frame.fill(0);
            for (let i = 0; i < l.frame && start + i < length; i++) {
                frame[i] = Math.max(-1, Math.min(1, samples[start + i]!));
            }
            encodeChannel(bits, frame, l, rate);
        }
        bits.align32();
        blocks.push(bits.take());
    }
    return blocks;
}

// A Bink audio file of the sound: each channel's samples (-1..1; one or two channels), at `rate`.
export function encode(channels: readonly Float32Array[], rate: number): Buffer {
    if (channels.length < 1 || channels.length > 2) throw new BinkAudioError("one or two channels");
    if (rate > 65535) throw new BinkAudioError("the rate doesn't fit");
    const l = layout(rate);
    const blocks = encodeBlocks(channels, l, rate);
    const samples = channels[0]!.length;
    const frames = Math.max(1, Math.ceil((samples * FPS) / rate));
    const blockBytes = l.block * channels.length * 2; // (the 16-bit samples a block decodes to)
    // the blocks each frame carries: the preload in the first, then as many as keep the sound ahead of the pictures
    const through = (frame: number): number =>
        frame === frames - 1
            ? blocks.length
            : Math.min(blocks.length, PRELOAD_BLOCKS + Math.ceil((frame * rate) / FPS / l.block));
    const frameData: Buffer[] = [];
    let used = 0;
    let firstDecoded = 0;
    for (let f = 0; f < frames; f++) {
        const until = Math.max(used, through(f));
        const audio = blocks.slice(used, until);
        const decoded = (until - used) * blockBytes;
        if (f === 0) firstDecoded = decoded;
        used = until;
        const packet = audio.length ? Buffer.concat([u32(decoded), ...audio]) : Buffer.alloc(0);
        frameData.push(Buffer.concat([u32(packet.length), packet, f === 0 ? VIDEO_KEY : VIDEO_DELTA]));
    }
    const indexBytes = 4 * (frames + 1);
    const header = Buffer.alloc(HEADER_BYTES);
    const total = HEADER_BYTES + indexBytes + frameData.reduce((n, d) => n + d.length, 0);
    header.write("BIKi", 0, "latin1");
    header.writeUInt32LE(total - 8, 4);
    header.writeUInt32LE(frames, 8);
    header.writeUInt32LE(Math.max(...frameData.map((d) => d.length)), 12);
    header.writeUInt32LE(frames, 16);
    header.writeUInt32LE(4, 20);
    header.writeUInt32LE(4, 24);
    header.writeUInt32LE(FPS, 28);
    header.writeUInt32LE(1, 32);
    header.writeUInt32LE(0, 36);
    header.writeUInt32LE(1, 40);
    header.writeUInt32LE(firstDecoded, 44);
    header.writeUInt16LE(rate, 48);
    header.writeUInt16LE(FLAG_DCT | FLAG_16BIT | (channels.length === 2 ? FLAG_STEREO : 0), 50);
    header.writeUInt32LE(0, 52);
    const index = Buffer.alloc(indexBytes);
    let at = HEADER_BYTES + indexBytes;
    for (let f = 0; f < frames; f++) {
        index.writeUInt32LE(at | (f === 0 ? 1 : 0), 4 * f);
        at += frameData[f]!.length;
    }
    index.writeUInt32LE(at, 4 * frames);
    return Buffer.concat([header, index, ...frameData]);
}

function u32(value: number): Buffer {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(value, 0);
    return b;
}

// The duration of a Bink audio file in seconds, by its sound (what it decodes to: the samples of its packets).
export function duration(data: Uint8Array): number {
    const header = readHeader(data);
    const view = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    let bytes = 0;
    for (let f = 0; f < header.frames; f++) {
        const at = view.readUInt32LE(HEADER_BYTES + 4 * f) & ~1;
        const size = view.readUInt32LE(at);
        if (size >= 4) bytes += view.readUInt32LE(at + 4);
    }
    return bytes / (2 * header.channels) / header.rate;
}
