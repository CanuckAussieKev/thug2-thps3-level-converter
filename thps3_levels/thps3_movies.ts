// (round T3CHEATS3, D-91) THPS3's movies for its ported career: each Data\MOVIES\<name>.mpg (MPEG program streams -
// MPEG-1 video, MP2 sound), its bytes as they are, into <staging>\movies\bik\thps3_<name>.mpg. Core's installFiles puts
// them in the data overlay's movies\bik; the engine plays a ported career's PlayMovie "movies\<name>" from there (the
// career's movie source thps3 - its movies only, never THUG2's of the same name), through its FFmpeg codec, which reads
// MPEG program streams (the decomp's src/media_ffmpeg/ffmpeg_playback.h).

import * as fs from "node:fs";
import * as path from "node:path";
import { findCaseless, resolveInstall } from "thug2-level-converter-core/lib/install.ts";

export const MOVIE_PREFIX = "thps3_";
export const MOVIE_FOLDER = path.join("movies", "bik");

// The movies copied into <out>\movies\bik; report lines added to `report`.
export function writeMovies(thps3Dir: string, out: string, report: string[]): string[] {
    const movies = findCaseless(resolveInstall(thps3Dir, "thps3"), "Data", "MOVIES");
    if (movies === null || !fs.statSync(movies).isDirectory()) {
        report.push("movies: THPS3's Data\\MOVIES not found - the career has no movies");
        return [];
    }
    const folder = path.join(out, MOVIE_FOLDER);
    fs.mkdirSync(folder, { recursive: true });
    const names: string[] = [];
    let bytes = 0;
    for (const file of fs.readdirSync(movies).sort()) {
        if (path.extname(file).toLowerCase() !== ".mpg") continue;
        const name = `${MOVIE_PREFIX}${path.basename(file, path.extname(file)).toLowerCase()}.mpg`;
        const target = path.join(folder, name);
        const source = path.join(movies, file);
        const size = fs.statSync(source).size;
        // (copied again only when it changed)
        if (!fs.existsSync(target) || fs.statSync(target).size !== size) fs.copyFileSync(source, target);
        names.push(name);
        bytes += size;
    }
    report.push(`movies: ${names.length} movies (movies\\bik\\${MOVIE_PREFIX}*.mpg, ${(bytes / 1e6).toFixed(1)} MB)`);
    return names;
}
