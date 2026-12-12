// NOT ORIGINAL (round C4MUSIC) - thps3_music.ts, mp3.ts's tables and bink_audio.ts. (The songs themselves are the
// user's: the decoder and the encoder were checked against Windows' MP3 decoder and FFmpeg's Bink audio decoder on
// THPS3's and THPS4's own files - the round's record.)

import assert from "node:assert/strict";
import { test } from "node:test";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import * as binkAudio from "./bink_audio.ts";
import { HUFFMAN, QUAD_A_LENGTHS } from "./mp3_tables.ts";
import { musicFile, playlist, splitTitle } from "./thps3_music.ts";

test("the MP3 Huffman tables are complete prefix codes (their lengths fill the code space exactly)", () => {
    for (const [table, size, lengths, codes] of HUFFMAN) {
        assert.equal(lengths.length, size * size, `table ${table}`);
        assert.equal(codes.length, size * size, `table ${table}`);
        let kraft = 0;
        const seen = new Set<string>();
        for (let i = 0; i < lengths.length; i++) {
            const length = parseInt(lengths[i]!, 36);
            kraft += 2 ** -length;
            assert.ok(codes[i]! < 2 ** length, `table ${table}: a code longer than its length`);
            seen.add(`${length}:${codes[i]}`);
        }
        assert.equal(kraft, 1, `table ${table}`);
        assert.equal(seen.size, lengths.length, `table ${table}: two codes alike`);
    }
    assert.equal(
        QUAD_A_LENGTHS.reduce((sum, length) => sum + 2 ** -length, 0),
        1,
    );
});

test("dct3 undoes dct2 (times N / 2, the first coefficient halved)", () => {
    const n = 64;
    const x = Float64Array.from({ length: n }, (_, i) => Math.sin(i * 0.37) + 0.25 * Math.cos(i * 1.9) + 0.1);
    const c = binkAudio.dct2(x);
    c[0] = c[0]! / 2;
    const y = binkAudio.dct3(c);
    for (let i = 0; i < n; i++) assert.ok(Math.abs((y[i]! * 2) / n - x[i]!) < 1e-12);
});

// A second of a stereo tone pair at 44.1 kHz.
function tone(rate: number, seconds: number): Float32Array[] {
    const n = Math.round(rate * seconds);
    const left = new Float32Array(n);
    const right = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        left[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / rate) + 0.1 * Math.sin((2 * Math.PI * 3000 * i) / rate);
        right[i] = 0.4 * Math.sin((2 * Math.PI * 660 * i) / rate);
    }
    return [left, right];
}

test("a sound encoded as Bink audio decodes back to it (the music files' layout, the sound's length)", () => {
    const rate = 44100;
    const sound = tone(rate, 1);
    const file = binkAudio.encode(sound, rate);
    const header = binkAudio.readHeader(file);
    assert.equal(header.revision, "BIKi");
    assert.equal(header.rate, rate);
    assert.equal(header.channels, 2);
    assert.ok(header.dct);
    assert.equal(header.fps, 15);
    assert.equal(header.frames, 15);
    assert.equal(file.readUInt16LE(50), binkAudio.FLAG_DCT | binkAudio.FLAG_STEREO | binkAudio.FLAG_16BIT);
    assert.equal(file.readUInt32LE(4), file.length - 8);
    assert.equal(file.readUInt32LE(56) & 1, 1); // (the first frame is the key frame)
    assert.equal(file.readUInt32LE(56 + 4 * 15), file.length); // (the index ends at the file's end)
    // whole blocks of 1920 samples: one second is 23 of them
    assert.equal(binkAudio.duration(file), (23 * 1920) / rate);
    const decoded = binkAudio.decode(file);
    for (let ch = 0; ch < 2; ch++) {
        let signal = 0;
        let noise = 0;
        for (let i = 0; i < sound[ch]!.length; i++) {
            signal += sound[ch]![i]! ** 2;
            noise += (decoded.channels[ch]![i]! - sound[ch]![i]!) ** 2;
        }
        const snr = 10 * Math.log10(signal / noise);
        assert.ok(snr > binkAudio.MASK_SNR_DB, `channel ${ch}: ${snr.toFixed(1)} dB`);
    }
});

test("a silent sound is small: runs of zeros", () => {
    const silent = [new Float32Array(44100), new Float32Array(44100)];
    const file = binkAudio.encode(silent, 44100);
    assert.ok(file.length < 4000, `${file.length} bytes`);
    const decoded = binkAudio.decode(file);
    assert.ok(decoded.channels[0]!.every((v) => v === 0));
});

// A .qb with one script: its statements' tokens (THPS3's format: 0x01 ends a line).
function qbScript(name: string, lines: (string | number | [string])[][]): Buffer {
    const parts: Buffer[] = [Buffer.from([0x23, 0x16]), u32(qb.checksum(name)), Buffer.from([0x01])];
    for (const line of lines) {
        for (const token of line) {
            if (typeof token === "number") parts.push(Buffer.from([token]));
            else if (Array.isArray(token)) {
                const text = Buffer.from(`${token[0]}\0`, "latin1");
                parts.push(Buffer.from([0x1b]), u32(text.length), text);
            } else parts.push(Buffer.from([0x16]), u32(qb.checksum(token)));
        }
        parts.push(Buffer.from([0x01]));
    }
    parts.push(Buffer.from([0x24, 0x00]));
    return Buffer.concat(parts);
}

function u32(value: number): Buffer {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(value >>> 0, 0);
    return b;
}

test("THPS3's playlist: LoadPermSongs' songs after LoadMusicHeader, each once", () => {
    const file = qbScript("LoadPermSongs", [
        ["AddMusicTrack", ["cky"], "FLAG_PERM", "TrackTitle", 0x07, ["96 Quite Bitter Beings"]],
        ["LoadMusicHeader", ["music\\music"]],
        ["AddMusicTrack", ["music\\afi"], "FLAG_PERM", "TrackTitle", 0x07, ["A.F.I.: The Boy Who Destroyed The World"]],
        ["AddMusicTrack", ["music\\ace"], "FLAG_PERM", "TrackTitle", 0x07, ["Motorhead: Ace Of Spades"]],
        ["LoadMusicHeader", ["music\\music"]],
        ["AddMusicTrack", ["music\\afi"], "FLAG_PERM", "TrackTitle", 0x07, ["A.F.I.: The Boy Who Destroyed The World"]],
    ]);
    assert.deepEqual(playlist(new qb.QbFile(file, "skater_sfx.qb")), [
        { file: "afi", text: "A.F.I.: The Boy Who Destroyed The World" },
        { file: "ace", text: "Motorhead: Ace Of Spades" },
    ]);
});

test("a title splits into the artist and the song at the first ': '", () => {
    assert.deepEqual(splitTitle("A.F.I.: The Boy Who Destroyed The World"), {
        band: "A.F.I.",
        title: "The Boy Who Destroyed The World",
    });
    assert.deepEqual(splitTitle("Zeke: Death Alley "), { band: "Zeke", title: "Death Alley" });
    assert.deepEqual(splitTitle("Untitled"), { band: "", title: "Untitled" });
});

test("a song's file is THUG2's music file name: the checksum of its name, 8 lower-case hex digits", () => {
    assert.match(musicFile("thps3_afi"), /^[0-9a-f]{8}\.bik$/);
    assert.equal(musicFile("THPS3_AFI"), musicFile("thps3_afi"));
    assert.equal(musicFile("thps3_afi"), `${(qb.checksum("thps3_afi") >>> 0).toString(16).padStart(8, "0")}.bik`);
});
