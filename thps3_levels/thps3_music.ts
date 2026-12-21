// NOT ORIGINAL (round C4MUSIC) - THPS3's soundtrack for its ported career: the songs THPS3 plays, converted from the
// user's own THPS3 into THUG2's music files, and the career's playlist.
//
// THPS3 (PC):
//   - its playlist is skater_sfx.qb's LoadPermSongs: LoadMusicHeader "music\music", then one AddMusicTrack per song -
//     AddMusicTrack "music\afi" FLAG_PERM TrackTitle="A.F.I.: The Boy Who Destroyed The World" (the script lists the
//     21 songs twice, the same; before them three test lines with no folder, which THPS3 never plays - they come before
//     LoadMusicHeader). THPS3 plays them as THUG2 does (THUG2's music player is THPS3's): shuffled - or in order -
//     each song once a round, its title on screen as "artist: title";
//   - a song is Data\music\<name>.mus: 4096 bytes THPS3 skips (THPS3.exe 0x00407F00 opens "%s%s.mus" and hands Miles
//     the file from offset 0x1000 as "\\\\<handle>,<size>.mp3"), then an MP3 (MPEG-1 Layer III, 44.1 kHz joint stereo,
//     96 kbit/s). The folder's gangsta.mus / gangsta2.mus aren't in the playlist.
// THUG2 plays its music from Data\streams\music\<checksum of the song's name>.bik (Bink audio): each song is decoded
// (mp3.ts) and encoded as one (bink_audio.ts) into <staging>\streams\music\, named "thps3_<name>" (THUG2's own songs
// have names of their own - "music\vag\songs\Aesop"; THPS4's are "thps4_..."). make_menu_level installs the folder
// into the data overlay (core ported_levels install: <staging>\streams\...), where the engine finds the songs. The
// career's `music` (careers/thps3.json) lists them - its playlist, played in place of THUG2's while the career runs
// (the decomp's engine/audio/music_player.h use_soundtrack).

import * as fs from "node:fs";
import * as path from "node:path";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import * as streamPack from "thug2-level-converter-core/level_port/stream_pack.ts";
import { resolveInstall } from "thug2-level-converter-core/lib/install.ts";
import * as binkAudio from "./bink_audio.ts";
import { installPath } from "./install_path.ts";
import { decodeMp3 } from "./mp3.ts";

export const PREFIX = "thps3_";
export const MUS_HEADER_BYTES = 0x1000;

// A song of the career's playlist: its name as THUG2's AddMusicTrack takes it ("music\thps3_afi" - the file is the
// checksum of the part after the last \), and the artist and title THUG2's screens show.
export interface Song {
    path: string;
    band: string;
    title: string;
}

// A playlist line of THPS3's: the file it names ("afi") and its title text ("A.F.I.: The Boy Who...").
export interface Track {
    file: string;
    text: string;
}

const c = qb.checksum;

// The songs LoadPermSongs adds (after its LoadMusicHeader; each once, in the script's order).
export function playlist(skaterSfx: qb.QbFile): Track[] {
    const statements = skaterSfx.scripts.get(c("LoadPermSongs"));
    if (statements === undefined) return [];
    const out: Track[] = [];
    let header = false;
    for (const statement of statements) {
        const name = (i: number): number | null => {
            const token = statement[i];
            return token !== undefined && token[0] === 0x16 ? token[1].readUInt32LE(0) : null;
        };
        const text = (token: [number, Buffer] | undefined): string | null =>
            token !== undefined && token[0] === 0x1b ? token[1].toString("latin1").replace(/\0+$/, "") : null;
        const command = name(0);
        if (command === c("LoadMusicHeader")) header = true;
        if (command !== c("AddMusicTrack") || !header) continue;
        const file = text(statement[1]);
        let title: string | null = null;
        for (let i = 2; i + 2 < statement.length; i++) {
            if (name(i) === c("TrackTitle") && statement[i + 1]![0] === 0x07) title = text(statement[i + 2]);
        }
        if (file === null) continue;
        const base = file.split(/[\\/]/).pop()!;
        if (out.some((t) => t.file.toLowerCase() === base.toLowerCase())) continue;
        out.push({ file: base, text: (title ?? base).trim() });
    }
    return out;
}

// "Artist: Title" as THUG2's playlist_tracks keeps it (band, track_title); no ": " - the whole text is the title.
export function splitTitle(text: string): { band: string; title: string } {
    const at = text.indexOf(": ");
    if (at < 0) return { band: "", title: text.trim() };
    return { band: text.slice(0, at).trim(), title: text.slice(at + 2).trim() };
}

// The music file of a song name (THUG2's: Data\streams\music\<checksum>.bik - "%.8x", lower case).
export const musicFile = (name: string): string => `${c(name).toString(16).padStart(8, "0")}.bik`;

function findCaseless(folder: string, name: string): string | null {
    if (!fs.existsSync(folder)) return null;
    const hit = fs.readdirSync(folder).find((n) => n.toLowerCase() === name.toLowerCase());
    return hit === undefined ? null : path.join(folder, hit);
}

// THPS3's songs converted into <out>\streams\music\ and the career's playlist; report lines added to `report`.
export function writeMusic(thps3Dir: string, out: string, report: string[]): Song[] {
    const data = installPath(resolveInstall(thps3Dir, "thps3"), "Data");
    const scripts = findCaseless(data, "Scripts");
    const sfx = scripts === null ? null : findCaseless(scripts, "skater_sfx.qb");
    const music = findCaseless(data, "music");
    if (sfx === null || music === null) {
        report.push("music: THPS3's skater_sfx.qb or Data\\music not found - the career keeps THUG2's music");
        return [];
    }
    const folder = path.join(out, "streams", "music");
    fs.mkdirSync(folder, { recursive: true });
    const songs: Song[] = [];
    let seconds = 0;
    let bytes = 0;
    for (const track of playlist(new qb.QbFile(fs.readFileSync(sfx), "skater_sfx.qb"))) {
        const source = findCaseless(music, `${track.file}.mus`);
        if (source === null) {
            report.push(`  music: ${track.file}.mus not found - left out`);
            continue;
        }
        const name = `${PREFIX}${track.file.toLowerCase()}`;
        const audio = decodeMp3(fs.readFileSync(source).subarray(MUS_HEADER_BYTES));
        const bik = binkAudio.encode(audio.channels, audio.rate);
        fs.writeFileSync(path.join(folder, musicFile(name)), bik);
        seconds += audio.channels[0]!.length / audio.rate;
        bytes += bik.length;
        songs.push({ path: `music\\${name}`, ...splitTitle(track.text) });
    }
    report.push(
        `music: ${songs.length} songs (streams\\music, ${(bytes / 1e6).toFixed(1)} MB, ${Math.round(seconds / 60)} min) - the career's playlist`,
    );
    return songs;
}

// (round NODROP) THPS3's streams the levels' scripts play (Obj_PlayStream / PlayStream - core streamsPlayed: names, randoms, parameters; their stream commands
// are kept since this round - core script_port) as a stream pack: each Data\Streams\<folder>\<name>.mp3 decoded and
// encoded as Bink audio (THUG2's stream format), into <staging>\streams\thps3\ (core stream_pack.ts), which
// make_menu_level installs and the engine adds to its streams. A stream THUG2 has already (`thug2Has`) is packed too and
// counted (round T1VOICE, the user's decision): while THPS3's career runs the engine looks its own pack up first (its
// career entry's stream_packs - make_menu_level; src/engine/audio/stream.h prefer_stream_packs), so it plays THPS3's
// recording there - THUG2's own outside it, as before. One no file of THPS3's is found for is reported.
export function writeStreams(
    thps3Dir: string,
    out: string,
    wanted: ReadonlySet<number>,
    thug2Has: ReadonlySet<number>,
    report: string[],
): void {
    const streamsDir = findCaseless(installPath(resolveInstall(thps3Dir, "thps3"), "Data"), "Streams");
    const files = new Map<number, string>();
    const walk = (dir: string): void => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            if (e.isDirectory()) walk(path.join(dir, e.name));
            else if (/\.mp3$/i.test(e.name))
                files.set(qb.checksum(e.name.replace(/\.mp3$/i, "")), path.join(dir, e.name));
        }
    };
    if (streamsDir !== null) walk(streamsDir);
    const streams: streamPack.Stream[] = [];
    const missing: string[] = [];
    let shared = 0;
    for (const c of [...wanted].sort((a, b) => a - b)) {
        const file = files.get(c);
        if (file === undefined) {
            missing.push(c.toString(16).padStart(8, "0"));
            continue;
        }
        if (thug2Has.has(c)) shared += 1;
        const audio = decodeMp3(fs.readFileSync(file));
        streams.push({ checksum: c, data: binkAudio.encode(audio.channels, audio.rate) });
    }
    if (streams.length) streamPack.writeStreamPack(out, "thps3", streams);
    report.push(
        `streams: ${streams.length} of THPS3's in streams${path.sep}thps3 (${shared} of their names THUG2's too - THPS3's play in its career)` +
            (missing.length ? `; not in THPS3's files: ${missing.join(", ")}` : ""),
    );
}
