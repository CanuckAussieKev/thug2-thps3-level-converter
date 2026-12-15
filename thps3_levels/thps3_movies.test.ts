import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { writeMovies } from "./thps3_movies.ts";

test("writeMovies - Data\\MOVIES\\*.mpg into movies\\bik\\thps3_<name>.mpg (round T3CHEATS3)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "movies-"));
    try {
        const movies = path.join(dir, "thps3", "Data", "MOVIES");
        fs.mkdirSync(movies, { recursive: true });
        fs.mkdirSync(path.join(dir, "thps3", "Data", "Levels")); // (what marks a THPS3 install)
        fs.writeFileSync(path.join(movies, "TONY.MPG"), Buffer.from([0, 0, 1, 0xba]));
        fs.writeFileSync(path.join(movies, "readme.txt"), "x");
        const report: string[] = [];
        const out = path.join(dir, "out");
        assert.deepEqual(writeMovies(path.join(dir, "thps3"), out, report), ["thps3_tony.mpg"]);
        assert.deepEqual(
            fs.readFileSync(path.join(out, "movies", "bik", "thps3_tony.mpg")),
            Buffer.from([0, 0, 1, 0xba]),
        );
        assert.match(report[0]!, /1 movies/);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
