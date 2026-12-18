// NOT ORIGINAL - every change the career made to THPS3's scripts, by kind (round SCRIPTDIFF): each script a career
// level runs - its load script, StartRunScript, its goal scripts and competition steps, the trigger scripts of the
// objects there at the start, and what those run (core port_diff liveScripts) - lined up with the one the career runs in
// its place (the career's own copy, else the level's free-skate one), statement by statement (core port_diff.ts). A
// pattern is reviewed once: --expected names each reviewed one with why it is THPS3's behaviour (or `NOT THE SAME` and
// what is lost).
//
//   node thps3_levels/port_diff.ts --source <THPS3's Data folder> --out <converter's output folder>
//                                  [--expected <file.json>] [--write <file.json>] [--report <file.md>] [<level>...]
//
// Compared with THPS3's files as they are: the career's decided conditions (careerEdit) are changes too, reviewed as the
// others. Exit code 1 when a pattern is found that isn't in --expected.

import * as fs from "node:fs";
import * as path from "node:path";
import * as portDiff from "thug2-level-converter-core/level_port/port_diff.ts";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import { helpFromHeader, isMain, print, runMain } from "thug2-level-converter-core/lib/cli.ts";

import * as thps3Career from "./thps3_career.ts";
import { careerEdit } from "./thps3_career_scripts.ts";

const EXPECTED = "thps3_levels/port_diff_expected.json";
// (the port's own prefix of a THPS3 name: thps3_panel_message for THPS3's panel_message)
const PORT_PREFIX = /^thps3_/i;
const OBJECT_COPY = /__.*$/;
const SPLIT_PREFIX = "thug2decomp_vanilla_";
const NO_HIDE = /^nohide_[a-z0-9]+_\d+$/;

const qbFiles = (folder: string): string[] =>
    fs
        .readdirSync(folder)
        .filter((f) => f.toLowerCase().endsWith(".qb"))
        .sort();
const findIn = (folder: string, name: string): string | undefined =>
    fs.readdirSync(folder).find((f) => f.toLowerCase() === name.toLowerCase());

export function diffLevel(
    level: thps3Career.CareerLevel,
    where: string,
    shared: readonly scriptPort.Source[],
    own: readonly scriptPort.Source[],
    career: scriptPort.Source,
    free: scriptPort.Source,
    found: Map<string, portDiff.Found>,
): number {
    const names = new Map<number, string>();
    for (const s of [...shared, ...own, free, career]) for (const [k, v] of s.names) names.set(k, v);
    const text = (n: number): string => names.get(n) ?? `#${n.toString(16)}`;
    // (the port's per-object copy of a script - BDJ_SHP_Bouncify__sb_deckchair01 - and its no-hide helpers - nohide_si_32
    // - by what they are)
    const word = (n: number): string =>
        text(n).toLowerCase().replace(PORT_PREFIX, "").replace(OBJECT_COPY, "").replace(NO_HIDE, "nohide_*");
    const source = new Map<number, readonly scriptPort.Tok[]>();
    for (const s of [...shared, ...own]) for (const [k, v] of s.scripts) source.set(k, v);
    const roots = [
        level.loadScript,
        "StartRunScript",
        ...thps3Career.goalScriptNames(level),
        ...(level.competition?.steps ?? []).map((s) => s.script),
    ].map((n) => qb.checksum(n));
    const nodes = portDiff.levelNodes(own, text);
    const live = portDiff.liveScripts(roots, source, nodes);
    const objects = new Set(nodes.map((n) => n.name.replace(PORT_PREFIX, "")));
    let looked = 0;
    for (const k of [...live].sort((a, b) => (text(a) < text(b) ? -1 : 1))) {
        // (where THUGPRO's edit of a script has a copy of its own for network games, the career runs THPS3's:
        // thug2decomp_vanilla_<name>)
        const split = qb.checksum(`${SPLIT_PREFIX}${text(k)}`);
        const plain = qb.checksum(`thps3_${text(k)}`);
        const body =
            career.scripts.get(split) ??
            career.scripts.get(k) ??
            career.scripts.get(plain) ??
            free.scripts.get(split) ??
            free.scripts.get(k) ??
            free.scripts.get(plain);
        if (body === undefined) continue;
        looked += 1;
        portDiff.record(found, `${where}:${text(k)}`, source.get(k)!, body, word, objects);
    }
    return looked;
}

function main(argv: readonly string[]): number {
    helpFromHeader(import.meta.url, argv);
    const value = (flag: string): string | undefined => {
        const i = argv.indexOf(flag);
        return i < 0 ? undefined : argv[i + 1];
    };
    const data = value("--source");
    const out = value("--out");
    if (data === undefined || out === undefined) {
        print("--source <THPS3's Data folder> and --out <converter's output folder> are needed (--help)");
        return 2;
    }
    const only = argv
        .filter((a, i) => !a.startsWith("--") && !argv[i - 1]?.startsWith("--"))
        .map((l) => l.toLowerCase());
    const scripts = path.join(data, findIn(data, "Scripts") ?? "Scripts");
    const levelsDir = path.join(data, findIn(data, "Levels") ?? "Levels");
    const files = qbFiles(scripts);
    // (the career's structure as the converter reads it: from the files with its decided conditions)
    const career = thps3Career.readCareer(
        files.flatMap((f) => {
            try {
                return [new qb.QbFile(careerEdit(fs.readFileSync(path.join(scripts, f))), f)];
            } catch {
                return [];
            }
        }),
    );
    // (THPS3's own files, as they are)
    const load = (file: string, label: string): scriptPort.Source =>
        new scriptPort.Source(fs.readFileSync(file), label.toLowerCase());
    const shared = files.map((f) => load(path.join(scripts, f), f));
    const found = new Map<string, portDiff.Found>();
    let levels = 0;
    let looked = 0;
    const outLevels = fs.readdirSync(path.join(out, "levels"));
    for (const level of career.levels) {
        const base = level.loadScript.replace(/^load_/i, "").toLowerCase();
        const folder = outLevels.find((d) => d.replace(PORT_PREFIX, "") === base);
        if (folder === undefined || (only.length > 0 && !only.includes(folder))) continue;
        const careerFile = path.join(out, "levels", folder, `${folder}_career.qb`);
        const sourceFolder = findIn(levelsDir, base);
        if (!fs.existsSync(careerFile) || sourceFolder === undefined) continue;
        const levelQb = findIn(path.join(levelsDir, sourceFolder), `${base}.qb`);
        if (levelQb === undefined) continue;
        levels += 1;
        looked += diffLevel(
            level,
            folder,
            shared,
            [load(path.join(levelsDir, sourceFolder, levelQb), levelQb)],
            new scriptPort.Source(fs.readFileSync(careerFile), "career", true),
            new scriptPort.Source(fs.readFileSync(path.join(out, "levels", folder, `${folder}.qb`)), "free", true),
            found,
        );
    }
    const fresh = portDiff.review(
        found,
        {
            expected: value("--expected") ?? EXPECTED,
            write: value("--write"),
            report: value("--report"),
            title: "THPS3's career scripts against THPS3's, by kind of change",
        },
        print,
    );
    print(`${levels} levels, ${looked} scripts: ${found.size} kinds of change, ${fresh.length} not reviewed`);
    return fresh.length > 0 || levels === 0 ? 1 : 0;
}

if (isMain(import.meta.url)) runMain(() => main(process.argv.slice(2)));
