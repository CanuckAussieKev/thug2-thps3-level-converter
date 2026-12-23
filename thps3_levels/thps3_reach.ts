// NOT ORIGINAL - the reachability audit of the converted THPS3 levels (round REACH2; core level_port/reach.ts): each level
// as THPS3 has it - its <level>.qb and the game's script files, from its levels.qb master_level_list entry's names
// (load_script, once_on_startup = StartRunScript - only this level's `if CareerLevelIs LevelNum_<x>` branches -,
// once_on_exit...), the nodes created at start, the engine's (restarts, rails), with THPS3's prefix rule (a name's start) -
// against the convert's output (free skate and career, THUG2's rule with the level's string prefixes). A finding is a
// thing THPS3 reaches that the port doesn't; each is listed with its mechanism (the converter step or engine gap that
// loses it), and the gate holds the counts to thps3_reach_allow.json.
//
//     node thps3_levels/thps3_reach.ts --staging <convert output> [--thug2 <THUG2>] [--source <THPS3>]
//         [--engine <engine_started_scripts.json>] [--tsv <file>] [--leftovers <file>] [--gate] [--write-allow] [level ...]

import * as fs from "node:fs";
import * as path from "node:path";
import { KEEP_CLASSES } from "thug2-level-converter-core/level_port/nodes.ts";
import { startsWithRule } from "thug2-level-converter-core/level_port/prefix_rule.ts";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import {
    defaultAliases,
    defaultReason,
    type Finding,
    type FindingKind,
    type Root,
} from "thug2-level-converter-core/level_port/reach.ts";
import {
    type AuditLevel,
    auditLevels,
    parseReachArgs,
    portSides,
    reportAudit,
    type SourceFile,
    sourceSide,
    stagingLevels,
    structRoots,
} from "thug2-level-converter-core/level_port/reach_load.ts";
import { isMain, runMain } from "thug2-level-converter-core/lib/cli.ts";
import { resolveInstall } from "thug2-level-converter-core/lib/install.ts";
import { installPath } from "./install_path.ts";
import * as thps3Career from "./thps3_career.ts";

export const ALLOW_FILE = path.join(import.meta.dirname, "thps3_reach_allow.json");
export const CAREER_ID = "thps3";

const read = (file: string): Buffer => fs.readFileSync(file);
const qbFiles = (dir: string): string[] =>
    fs
        .readdirSync(dir)
        .filter((f) => f.toLowerCase().endsWith(".qb"))
        .sort()
        .map((f) => path.join(dir, f));

// THPS3's level entries (levels.qb master_level_list) by their load script, Load_<folder> in lower case.
function levelEntries(scriptsDir: string): Map<string, qb.QbValue> {
    const q = new qb.QbFile(read(installPath(scriptsDir, "levels.qb")), "levels.qb");
    const out = new Map<string, qb.QbValue>();
    const list = q.get("master_level_list");
    for (const v of Array.isArray(list) ? list : []) {
        if (!(v instanceof qb.Struct)) continue;
        const load = v.get("load_script");
        if (load instanceof qb.Name) out.set(q.names.get(load.value)?.toLowerCase() ?? "", v);
    }
    return out;
}

const CAREER_LEVEL_IS = qb.checksum("CareerLevelIs");

// The levels of a staging to audit: its levels.json entries with a THPS3 folder.
export function auditInputs(
    staging: string,
    thps3: string,
    thug2: string,
    engine: Root[],
    only: readonly string[] = [],
): AuditLevel[] {
    const root = resolveInstall(thps3, "thps3");
    const scriptsDir = installPath(root, "Data", "Scripts");
    const levelsDir = installPath(root, "Data", "Levels");
    const structs = levelEntries(scriptsDir);
    // (THPS3's career: each level's LevelNum_ - StartRunScript's `if CareerLevelIs LevelNum_<x>` branches are that
    // level's alone)
    const career = thps3Career.readCareer(
        qbFiles(scriptsDir).flatMap((f) => {
            try {
                return [new qb.QbFile(read(f), f)];
            } catch {
                return [];
            }
        }),
    );
    const game: SourceFile[] = qbFiles(scriptsDir).map((f) => ({
        data: read(f),
        label: path.basename(f).toLowerCase(),
    }));
    const out: AuditLevel[] = [];
    for (const [level, entry] of stagingLevels(staging)) {
        if (only.length && !only.includes(level)) continue;
        const folderName = typeof entry.folder === "string" ? entry.folder : null;
        if (folderName === null) continue;
        const folder = fs.readdirSync(levelsDir).find((f) => f.toLowerCase() === folderName.toLowerCase());
        if (folder === undefined) continue;
        const own = qbFiles(path.join(levelsDir, folder)).map((f) => ({
            data: read(f),
            label: path.basename(f).toLowerCase(),
        }));
        const ownLabels = new Set(own.map((f) => f.label));
        const main = own.find((f) => f.label === `${folderName.toLowerCase()}.qb`);
        if (main === undefined) continue;
        const q = new qb.QbFile(main.data, main.label);
        const array = q.get("NodeArray");
        const struct = structs.get(`load_${folderName.toLowerCase()}`);
        const levelNum = career.levels.find(
            (l) => l.loadScript.toLowerCase() === `load_${folderName.toLowerCase()}`,
        )?.levelNum;
        const levelNumKey = levelNum === undefined ? 0 : qb.checksum(levelNum);
        const entries: Root[] = [
            ...(struct !== undefined ? structRoots(struct, "levels.qb master_level_list entry") : []),
        ];
        out.push({
            source: sourceSide({
                game: "thps3",
                level,
                files: [...own, ...game],
                weights: false,
                nodeArray: Array.isArray(array) ? array : [],
                entries,
                rule: startsWithRule,
                skipBranch: (cmd, arg) => cmd === CAREER_LEVEL_IS && arg !== levelNumKey,
                keptLists: [TRIGGER_SCRIPTS],
                thug2,
                own: (label) => ownLabels.has(label),
            }),
            ports: portSides({ staging, level, thug2, career: CAREER_ID, engine, keptLists: [TRIGGER_SCRIPTS] }),
            levelFile: (label) => ownLabels.has(label),
        });
    }
    return out;
}

// (round TRIGGERONLY) The level's TriggerScripts list (every TriggerScript its node array names): THPS3's engine reads
// it only to take the scripts out again - 0x0042C720 looks the global up and removes each name in it from the script
// table (0x00426110), called by the level unload (0x0041D120, which then removes TriggerScripts and NodeArray
// themselves) and before a level's node array is loaded (0x00419C60, 0x00469420); nothing in THPS3.exe runs an entry of
// it. A script only it names is THPS3's leftover - brought all the same (the list too: THUG2 takes the scripts out with
// the level's file, unload_qb), its absence a finding.
export const TRIGGER_SCRIPTS: Root = {
    key: qb.checksum("TriggerScripts"),
    why: "the level's TriggerScripts list (THPS3's engine only unloads the scripts by it: 0x0042C720)",
};

// The mechanism of a finding (the converter step that loses it), where the default's (by class / file) isn't one.
export function mechanism(f: Finding): string | null {
    const cls = f.what.split("/")[0] ?? "";
    if (f.kind === "lost node" && KEEP_CLASSES.has(cls)) return `${cls}: a kept class, this node not brought`;
    if (f.kind === "lost node" && cls === "waypoint")
        return "waypoint: path_spawns keeps only those a kept path or script uses";
    return null;
}

export const reasonOf = (kind: FindingKind, mech: string): string => defaultReason(kind, mech, "thps3");

export function main(argv: readonly string[] = process.argv.slice(2)): number {
    const a = parseReachArgs("thps3_levels/thps3_reach.ts", argv);
    const inputs = auditInputs(a.staging, a.source ?? "C:\\Games\\THPS3", a.thug2, a.engine, a.levels);
    const result = auditLevels(inputs, { aliases: defaultAliases("thps3"), mechanism: (f) => mechanism(f) });
    return reportAudit(
        a,
        result,
        inputs.map((l) => l.source.level),
        ALLOW_FILE,
        reasonOf,
    );
}

if (isMain(import.meta.url)) await runMain(() => main());
