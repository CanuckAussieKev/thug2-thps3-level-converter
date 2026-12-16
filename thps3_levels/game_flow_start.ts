// NOT ORIGINAL - (round ZFSHOP2) what THPS3's game flow does to a level's nodes when the level starts: the start state
// a ported level begins in, besides its own load script's (ported as the level's setup).
//
// THPS3's engine runs the game script InitializeGameFlow when it starts the game's level (its name is text in
// THPS3.exe; no script of the game calls it): it loads the requested level (LoadRequestedLevel - the level's own load
// script, Load_<level>, ported as the level's), then, in a front-end game mode, sets the front end up, then runs the
// game's standard flow. What it does to the level's nodes - Create / Kill / Visible / Invisible by name or prefix, the
// scripts it calls followed (start_state.ts) - is part of the level's start: THPS3 never shows the level without it.
// Only what it surely does is kept (a branch on a condition not known here, a random, a switch: left out).
//
// Its conditions, as THPS3 decides them where the level starts:
// - InFrontEnd: whether the game mode the level is loaded in is a front end - gamemode.qb's mode structure with
//   is_frontend=1 (THPS3: mode_skateshop). A level is loaded in such a mode by a game script that sets the mode
//   (SetGameType <mode>) and requests the level (Request_Level level=<its load script>): THPS3's start_main_menu,
//   the skate shop. Every other level is loaded in a playing mode (career, free skate, a contest...).
// - OnServer: false (THUG2 free skate's offline game; network games have their own flow).
// The rest as offline free skate decides them (start_state.ts).
//
// The skate shop: InitTVScreensVisibility (`Invisible prefix="ss_go_TV_"`, `Visible name=ss_go_TV_THPScreen`) - THPS3
// shows one TV picture of its level select's at a time; before this its playable shop drew all thirteen at once, on
// the same plane (z-fighting).

import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import { Name, type QbFile, type QbValue, Struct } from "thug2-level-converter-core/level_port/qb.ts";
import { unpackNumbers } from "thug2-level-converter-core/lib/struct.ts";
import * as startState from "./start_state.ts";

const c = qb.checksum;

// THPS3's engine facts: the game script its engine runs when the game's level starts (THPS3.exe holds its name), the
// condition commands it decides by the game mode and by the network, the commands that set the mode and request a
// level.
export const LEVEL_START_FLOW = "InitializeGameFlow";
const IN_FRONT_END = c("InFrontEnd");
const ON_SERVER = c("OnServer");
const SET_GAME_TYPE = c("SetGameType");
const REQUEST_LEVEL = c("Request_Level");
const LEVEL_KEY = c("level");

const u32 = (b: Buffer): number => unpackNumbers("<I", b)[0]!;

// The game modes that are a front end: the mode structures with is_frontend=1, by their name= (SetGameType's
// argument).
export function frontEndModes(files: readonly QbFile[]): Set<number> {
    const out = new Set<number>();
    const walk = (v: QbValue | undefined): void => {
        if (v instanceof Struct) {
            const mode = v.get("name");
            if (mode instanceof Name && v.get("is_frontend") === 1) out.add(mode.value);
            for (const [, x] of v.entries) walk(x);
        } else if (Array.isArray(v)) for (const x of v) walk(x);
    };
    for (const f of files) for (const [, value] of f.globals) walk(value);
    return out;
}

// The load scripts (checksums) of the levels the game's scripts load in a front-end mode: a script that sets such a
// mode and requests a level.
export function frontEndLoads(files: readonly QbFile[]): Set<number> {
    const modes = frontEndModes(files);
    const out = new Set<number>();
    const firstName = (line: qb.Statement): number | null =>
        line.length > 1 && line[1]![0] === 0x16 && line[1]![1].length === 4 ? u32(line[1]![1]) : null;
    for (const f of files) {
        for (const lines of f.scripts.values()) {
            const verbOf = (line: qb.Statement): number =>
                line[0]?.[0] === 0x16 && line[0][1].length === 4 ? u32(line[0][1]) : -1;
            const frontEnd = lines.some((l) => verbOf(l) === SET_GAME_TYPE && modes.has(firstName(l) ?? -1));
            if (!frontEnd) continue;
            for (const line of lines) {
                if (verbOf(line) !== REQUEST_LEVEL) continue;
                for (let k = 2; k < line.length; k++) {
                    const key = line[k - 2]!;
                    if (
                        line[k]![0] === 0x16 &&
                        line[k - 1]![0] === 0x07 &&
                        key[0] === 0x16 &&
                        u32(key[1]) === LEVEL_KEY
                    )
                        out.add(u32(line[k]![1]));
                }
            }
        }
    }
    return out;
}

export interface FlowChange {
    name: number; // the node
    state: startState.Shown; // where the game flow leaves it
    by: string; // the script and command
}

// The nodes of `nodes` THPS3's level-start game flow surely changes, and how - run over the game's script files
// (`files`), the level loaded by `loadScript` (its Load_<level>). `names`: checksum -> text (the node names, for
// prefix=).
export function gameFlowStart(
    files: readonly QbFile[],
    nodes: readonly Struct[],
    names: ReadonlyMap<number, string>,
    loadScript: number,
): FlowChange[] {
    const level: startState.LevelScripts = { nodes: [...nodes], scripts: new Map(), names: new Map(names) };
    for (const f of files) {
        for (const [k, v] of f.scripts) level.scripts.set(k, v);
        for (const [k, v] of f.names) if (!level.names.has(k)) level.names.set(k, v);
    }
    const conditions = new Map<number, boolean>([
        [IN_FRONT_END, frontEndLoads(files).has(loadScript)],
        [ON_SERVER, false],
    ]);
    const state = startState.startState(level, [c(LEVEL_START_FLOW)], conditions);
    const out: FlowChange[] = [];
    for (const s of state.values()) {
        if (!s.sure || s.state === s.initial) continue;
        out.push({ name: s.name, state: s.state, by: s.by });
    }
    return out.sort((a, b) => a.name - b.name);
}

// The NeverScript statements that put the nodes in that state, for the level's setup script: a node left hidden is
// made invisible, one made is created, one killed killed.
export function flowStatementsNs(changes: readonly FlowChange[], names: ReadonlyMap<number, string>): string {
    const verb: Record<startState.Shown, string> = { hidden: "Invisible", on: "Create", off: "Kill" };
    return changes
        .map((ch) => `    ${verb[ch.state]} name=${qb.nameText(ch.name, names)} \n`)
        .sort()
        .join("");
}
