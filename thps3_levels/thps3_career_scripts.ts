// THPS3's career goals in the level scripts (round CAREER3b): the career's own copy of a level's scripts, translated
// as the free-skate ones are but keeping what completes THPS3's trick spot and scripted goals. Written only into the
// career's .qb (thps3_career.ts careerLevelQb), which the ported career loads after the level's own .qb: a script of
// the same name there replaces the level's for that load. Free skate and network games never read it.
//
// What the career copy changes (THPS3's Data\Scripts, the level designers' files and the level's .qb):
// - `if IsCareerMode` is decided true: the career .qb is loaded only in THPS3's career (THPS3's own career-only parts
//   of the level scripts - goal_scripts.qb's Goal_SKATE_Letter_S `if IsCareerMode else Die`, Foundry's valve counter -
//   run there; THUG2's IsCareerMode is its story mode's is_career, false in the ported career).
// - `if ProfileEquals trickstyle = street` is decided true and `vert` false: the career's skater is THPS3's custom
//   skater (thps3_career.ts PickupRule) and THUG2's custom skater's trickstyle is street (THUG2's skater_profile.qb
//   default profile `trickstyle=street`; THUG2's pros have none, so the command is false for both styles).
// - `GetGoal Goal=GOAL_<x>` asks THUG2's goal manager about the career's goal of that kind (GoalManager_HasWonGoal
//   name=<level>_classic_goal_<kind>); a THPS3 goal the career hasn't (medals, deck, stat points) is false.
// - Got_TrickSpot / Got_Scripted1-3 (goal_scripts.qb: SetGoal of GOAL_TRICKSPOT / GOAL_SCRIPTED1-3) are kept as
//   calls of the career .qb's own scripts of those names, each setting its goal's flag (CAREER_SCRIPTS_NS).
// - StartGapTrick (THPS3.exe: the skater's member 0xFC4F2009, 0x004B1F0C - keeps the trick text and the gapscript;
//   CheckGapTricks, run by THPS3's land script, starts the gapscript when the landed combo's tricks have that text,
//   0x004AF677 / 0x00456140; a bail clears them) as thps3_career_start_gap_trick: THUG2's StartGapTrick is another
//   mechanism (a gap's trick, marked done by its EndGap - gap_entry.cpp start_gap_trick / note_gap_trick), so the
//   career's script watches the combo instead (GetNumberOfTrickOccurrences, the skater's score pot, IsInBail).
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import { Float } from "thug2-level-converter-core/lib/numbers.ts";
import type { FlagGoal } from "./thps3_career.ts";

const c = qb.checksum;
const EOL = new Set([0x01, 0x02]);

// The THPS3 goal numbers' names (goal_scripts.qb GOAL_*) -> the career's goal type (goalIds).
export const GOAL_KINDS: ReadonlyMap<number, string> = new Map(
    [
        ["GOAL_HIGHSCORE", "HighScore"],
        ["GOAL_PROSCORE", "ProScore"],
        ["GOAL_SICKSCORE", "SickScore"],
        ["GOAL_SKATE", "Skate"],
        ["GOAL_TAPE", "SecretTape"],
        ["GOAL_TRICKSPOT", "TrickSpot"],
        ["GOAL_SCRIPTED1", "Scripted1"],
        ["GOAL_SCRIPTED2", "Scripted2"],
        ["GOAL_SCRIPTED3", "Scripted3"],
    ].map(([k, v]) => [c(k!), v!]),
);

// goal_scripts.qb's scripts the career keeps as calls (defined by the career's .qb) and their goal.
export const GOT_SCRIPTS: ReadonlyMap<string, FlagGoal> = new Map([
    ["Got_TrickSpot", "TrickSpot"],
    ["Got_Scripted1", "Scripted1"],
    ["Got_Scripted2", "Scripted2"],
    ["Got_Scripted3", "Scripted3"],
]);
export const START_GAP_TRICK = "thps3_career_start_gap_trick";
const GAP_TRICK = "thps3_career_gap_trick";

// The career's names the translator takes as the level's own (scriptPort TranslatorOptions.provided).
// (THPS3's Obj_Var commands too: the translator checks a rewritten statement by its first word - CareerVars makes them
// calls of the career's scripts and GetSingleTag tests)
export const CAREER_PROVIDED: readonly number[] = [
    ...GOT_SCRIPTS.keys(),
    START_GAP_TRICK,
    "Obj_VarSet",
    "Obj_VarInc",
    "Obj_VarEQ",
    "Obj_VarGT",
].map(c);

// THPS3 script file bytes with the career's decided conditions written in (same length: the command's checksum
// replaced by script_port's ALWAYS / NEVER marker, as TP-41's editScripts does).
export function careerEdit(data: Buffer): Buffer {
    let toks: qb.Token[];
    try {
        toks = [...qb.tokens(data)];
    } catch {
        return data; // (a file the tokenizer can't take has no scripts - scriptNames skips it too)
    }
    const out = Buffer.from(data);
    let line: qb.Token[] = [];
    const flush = (): void => {
        if (line.length && line[0]![1] === 0x25) {
            let k = 1;
            while (k < line.length && line[k]![1] === 0x39) k++;
            const tok = line[k];
            const word = (j: number): number | null => {
                const t = line[j];
                return t !== undefined && t[1] === 0x16 ? t[2].readUInt32LE(0) : null;
            };
            let marker: string | null = null;
            if (word(k) === c("IsCareerMode")) marker = scriptPort.ALWAYS;
            if (word(k) === c("ProfileEquals") && word(k + 1) === c("trickstyle") && line[k + 2]?.[1] === 0x07) {
                if (word(k + 3) === c("street")) marker = scriptPort.ALWAYS;
                else if (word(k + 3) === c("vert")) marker = scriptPort.NEVER;
            }
            if (marker !== null && tok !== undefined) out.writeUInt32LE(c(marker), tok[0] + 1);
        }
        line = [];
    };
    for (const tok of toks) {
        if (EOL.has(tok[1])) flush();
        else line.push(tok);
    }
    flush();
    return out;
}

// THPS3's on-screen messages in the career copy (round SUBHOUSES): `LaunchPanelMessage "<text>" properties=<style>`
// and `LaunchLocalMessage [id=<id>] "<text>" <style>` - a counting goal's progress ("3 of 5 Valves Un-Jammed",
// Foundry's CJR_Foun_Valve_Counter_Hit), a pick-up's, a goal's lines. THUG2's LaunchPanelMessage does nothing and it
// has no LaunchLocalMessage, so they never showed: each becomes THUG2's create_panel_message with the text (and the
// id) in THPS3's own style (round GOALFLOW: MessageStyles - before, THUG2's panel-message script of the style's name
// or THUG2's goal title, panel_message_goal, which stays on screen: THPS3's counters' "2 of 5" and "3 of 5" were
// drawn over each other). A message rewritten to null is left out (the translator drops a statement its rewrite
// refuses).
export const MESSAGE_COMMANDS = ["LaunchPanelMessage", "LaunchLocalMessage"] as const;
export const DEFAULT_STYLE = "message_prop_default";
export const CREATE_PANEL_MESSAGE = "create_panel_message";
export function messageRewrite(styles: MessageStyles): (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null {
    return (toks) => {
        const i = toks[0]!.i;
        const text = toks.find((t, k) => k > 0 && (t.t === 0x1b || t.t === 0x1c) && toks[k - 1]?.t !== 0x07);
        // (a text with no letter or digit is THPS3's font's icon - "@", the axe pick-up's panel_message_PickUp and
        // PickUpVoided: an icon shown and taken away, not a message - left out)
        if (text === undefined || !/[A-Za-z0-9]/.test(text.p.toString("latin1"))) return null;
        let id: scriptPort.Tok | null = null;
        let style: number | null = null;
        for (let k = 1; k < toks.length; k++) {
            const t = toks[k]!;
            if (t.t !== 0x16) continue;
            if (toks[k + 1]?.t === 0x07) {
                if (t.name() === c("id") && toks[k + 2]?.t === 0x16) id = toks[k + 2]!;
                if (t.name() === c("properties") && toks[k + 2]?.t === 0x16) style = toks[k + 2]!.name();
                k += 2;
            } else if (style === null) style = t.name(); // (LaunchLocalMessage's bare style name)
        }
        const eq = (): scriptPort.Tok => new scriptPort.Tok(0x07, Buffer.alloc(0), i);
        const out = [scriptPort.nameTok(c(CREATE_PANEL_MESSAGE), i)];
        if (id !== null) out.push(scriptPort.nameTok(c("id"), i), eq(), scriptPort.nameTok(id.name()!, i));
        out.push(scriptPort.nameTok(c("text"), i), eq(), new scriptPort.Tok(text.t, text.p, i));
        // (no style named: THPS3's default, message_prop_default - LaunchPanelMessage's, THPS3.exe 0x0045B790, and
        // skutils.qb's LaunchLocalMessage's)
        const ported = styles.use(style ?? c(DEFAULT_STYLE));
        if (ported === null) {
            // (a style THPS3 doesn't define: THUG2's goal message - none of the career's)
            out.push(scriptPort.nameTok(c("style"), i), eq(), scriptPort.nameTok(c("panel_message_goal"), i));
            return out;
        }
        const tok = (t: number): scriptPort.Tok => new scriptPort.Tok(t, Buffer.alloc(0), i);
        const int = (v: number): scriptPort.Tok => {
            const b = Buffer.alloc(4);
            b.writeInt32LE(v);
            return new scriptPort.Tok(0x17, b, i);
        };
        const named = (text: string): scriptPort.Tok => scriptPort.nameTok(styles.named(text), i);
        out.push(named("font_face"), eq(), named(ported.font));
        out.push(named("rgba"), eq(), tok(0x05), ...ported.rgba.map(int), tok(0x06));
        out.push(scriptPort.nameTok(c("style"), i), eq(), named(ported.script));
        return out;
    };
}

// THPS3's message styles (round GOALFLOW): a style is a global structure (goal_scripts.qb's panel_message_goal...) -
// its font, colours and key_points: the message's place, scale and alpha at times from its start. THPS3.exe reads
// them at 0x004571D0 / 0x00457760: a key's missing pos, scale or alpha is the key before's (the first's: the base -
// 0, 1, 128); `time` (seconds from the start, times 1000) is the time the key is reached; each frame the message moves
// on to the next key once its time has come (one key a frame: a key whose time has passed is reached on the next
// frame), in between it is interpolated linearly (0x004574C0); after the last key the message is gone. A key
// time of 100000 s and more is THPS3's "until taken away" (panel_message_XtoContinue's 1000000000, the pick-ups'
// 1200: kept - its message has an id that a later message or script replaces). Each style a message names becomes a
// THUG2 screen-element script, thps3_style_<name>: DoMorph to each key, then Die. Its font is THUG2's font for THPS3's
// (FONTS) and its colour THPS3's first colour, given to create_panel_message.
export interface PortedStyle {
    script: string;
    font: string;
    rgba: readonly number[];
}
// THPS3's fonts (Data\Fonts) -> THUG2's of the same use: the big title / goal fonts, the small text, the trick and
// score fonts.
export const FONTS: ReadonlyMap<string, string> = new Map([
    ["title", "testtitle"],
    ["large", "testtitle"],
    ["font2", "dialog"],
    ["small", "small"],
    ["trick", "newtrickfont"],
    ["score", "timerfont"],
]);
const UNTIL_TAKEN_AWAY = 100000; // (seconds)
export class MessageStyles {
    private readonly globals: ReadonlyMap<number, qb.QbValue>;
    private readonly text: (n: number) => string;
    private readonly used = new Map<number, { style: PortedStyle; lines: string[] }>();
    private readonly names: Map<number, string> | null;
    // (`names`: the career's name table - the names the rewritten messages add are put in it)
    constructor(
        globals: ReadonlyMap<number, qb.QbValue>,
        text: (n: number) => string,
        names: Map<number, string> | null = null,
    ) {
        this.globals = globals;
        this.text = text;
        this.names = names;
    }

    // The checksum of `text`, a name the rewritten messages write (put in the career's name table).
    named(text: string): number {
        this.names?.set(c(text), text);
        return c(text);
    }

    // The ported style of THPS3's style `name` (null: THPS3 defines none).
    use(name: number): PortedStyle | null {
        const done = this.used.get(name);
        if (done !== undefined) return done.style;
        const value = this.globals.get(name);
        if (!(value instanceof qb.Struct)) return null;
        const fontFile = this.field(value, "font");
        const fontName = typeof fontFile === "string" ? fontFile.replace(/\.fnt$/i, "").toLowerCase() : "";
        const colours = this.field(value, "colors");
        const first = Array.isArray(colours) ? colours[0] : undefined;
        let rgba = [128, 128, 128, 128];
        if (first instanceof qb.Struct) {
            const colour = first.entries.find(([k, v]) => k === null && v instanceof qb.Vector)?.[1] as
                | qb.Vector
                | undefined;
            const alpha = numberOf(first.get("alpha"));
            if (colour !== undefined) rgba = [...colour.values.slice(0, 3).map(Math.round), 128];
            if (alpha !== null) rgba[3] = Math.round(alpha);
        }
        const script = `thps3_style_${this.text(name).toLowerCase()}`;
        const style: PortedStyle = { script, font: FONTS.get(fontName) ?? "testtitle", rgba };
        const keys = this.field(value, "key_points");
        this.used.set(name, { style, lines: styleLines(script, Array.isArray(keys) ? keys : []) });
        return style;
    }

    // A style's field: its own, else its base styles' (a style naming another global structure as an unnamed entry -
    // skutils.qb's blue_box_props = { default_box_props ... } - has that one's fields under its own; the last named
    // base first).
    private field(style: qb.Struct, key: string, depth = 0): qb.QbValue | undefined {
        const own = style.get(key);
        if (own !== undefined || depth > 8) return own;
        for (const [k, v] of [...style.entries].reverse()) {
            const base = k === null && v instanceof qb.Name ? this.globals.get(v.value) : undefined;
            const found = base instanceof qb.Struct ? this.field(base, key, depth + 1) : undefined;
            if (found !== undefined) return found;
        }
        return undefined;
    }

    // The scripts of the styles used, as NeverScript text.
    stylesNs(): string {
        const lines = [...this.used.values()]
            .sort((a, b) => (a.style.script < b.style.script ? -1 : a.style.script > b.style.script ? 1 : 0))
            .flatMap((u) => u.lines);
        return lines.length ? `${lines.join("\n")}\n` : "";
    }
}

function numberOf(value: qb.QbValue | undefined): number | null {
    if (typeof value === "number") return value;
    return value instanceof Float ? value.value : null;
}
const num = (v: number): string => (Number.isInteger(v) ? `${v}.0` : String(Math.round(v * 10000) / 10000));
export function styleLines(script: string, keys: readonly qb.QbValue[]): string[] {
    const lines = [`script ${script} {`];
    let pos: readonly number[] = [0, 0];
    let scale = 1;
    let alpha = 128;
    let before = 0;
    let held = false;
    keys.forEach((key, k) => {
        if (!(key instanceof qb.Struct)) return;
        const at = key.get("pos");
        if (at instanceof qb.Vector) pos = at.values;
        scale = numberOf(key.get("scale")) ?? scale;
        alpha = numberOf(key.get("alpha")) ?? alpha;
        const time = numberOf(key.get("time")) ?? 0;
        if (time >= UNTIL_TAKEN_AWAY) {
            held = true;
            return;
        }
        if (held) return;
        const step = k === 0 ? 0 : Math.max(0, time - before);
        before = Math.max(before, time);
        lines.push(
            `    DoMorph time=${num(step)} pos=(${num(pos[0] ?? 0)}, ${num(pos[1] ?? 0)}) scale=${num(scale)} ` +
                `alpha=${num(Math.min(alpha, 128) / 128)}`,
        );
    });
    if (!held) lines.push("    Die");
    lines.push("}");
    return lines;
}

// The translator's rewrites for the career copy (scriptPort TranslatorOptions.rewrites): GetGoal, StartGapTrick and
// THPS3's messages (messageRewrite - `styles`: THPS3's message styles, MessageStyles).
export function careerRewrites(
    level: string,
    goals: ReadonlySet<string>,
    base: ReadonlyMap<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> = new Map(),
    styles: MessageStyles | null = null,
    trickNames: readonly string[] = [],
): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    const out = new Map(base);
    if (styles !== null) for (const m of MESSAGE_COMMANDS) out.set(c(m), messageRewrite(styles));
    out.set(c("GetGoal"), (toks) => {
        // GetGoal Goal=GOAL_<x> -> GoalManager_HasWonGoal name=<level>_classic_goal_<kind>; null (false) when the
        // career has no such goal here
        const at = toks.findIndex((t, k) => t.name() === c("Goal") && toks[k + 1]?.t === 0x07);
        const value = at < 0 ? undefined : toks[at + 2];
        const kind = value?.t === 0x16 ? GOAL_KINDS.get(value.name()!) : undefined;
        const id = kind === undefined ? null : `${level}_classic_goal_${kind}`;
        if (id === null || !goals.has(id)) return null;
        const i = toks[0]!.i;
        return [
            scriptPort.nameTok(c("GoalManager_HasWonGoal"), i),
            scriptPort.nameTok(c("name"), i),
            new scriptPort.Tok(0x07, Buffer.alloc(0), i),
            scriptPort.nameTok(c(id), i),
        ];
    });
    // StartGapTrick tricktext="x" gapscript=<script> -> thps3_career_start_gap_trick, the same parameters (gapscript
    // stays a script the skater runs: script_port's SCRIPT_KEYS brings it along) and tricktexts=[...]: the names of
    // THUG2's tricks that THPS3's test takes for the text (gapTrickNames)
    out.set(c("StartGapTrick"), (toks) => {
        const i = toks[0]!.i;
        const at = toks.findIndex((t, k) => t.name() === c("tricktext") && toks[k + 1]?.t === 0x07);
        const text = at < 0 ? undefined : toks[at + 2];
        const call = [scriptPort.nameTok(c(START_GAP_TRICK), i), ...toks.slice(1)];
        if (text === undefined || (text.t !== 0x1b && text.t !== 0x1c)) return call;
        const wanted = text.p.toString("latin1").replace(/\0+$/, "");
        const names = gapTrickNames(wanted, trickNames);
        call.push(scriptPort.nameTok(c("tricktexts"), i), new scriptPort.Tok(0x07, Buffer.alloc(0), i));
        call.push(new scriptPort.Tok(0x05, Buffer.alloc(0), i));
        for (const n of names) call.push(new scriptPort.Tok(0x1b, Buffer.from(`${n}\0`, "latin1"), i));
        call.push(new scriptPort.Tok(0x06, Buffer.alloc(0), i));
        return call;
    });
    return out;
}

// The career .qb's own scripts (NeverScript): the Got_ scripts of the goals the level has, and the gap trick watch.
export function careerScriptsNs(level: string, flags: readonly FlagGoal[]): string {
    const lines: string[] = [];
    for (const [script, kind] of GOT_SCRIPTS) {
        if (!flags.includes(kind)) continue;
        lines.push(`script ${script} {`, `    GoalManager_SetGoalFlag name=${level}_classic_goal_${kind} got_1 1`, "}");
    }
    lines.push(
        // (run by the skater, as THPS3's StartGapTrick: the watch spawned on it)
        `script ${START_GAP_TRICK} {`,
        `    Obj_SpawnScript ${GAP_TRICK} params={tricktexts=<tricktexts> gapscript=<gapscript>}`,
        "}",
        // (THPS3's CheckGapTricks: when the combo going on lands with the trick among its tricks, the gapscript runs on
        // the skater; a bail ends it without. The combo: the skater's score pot - one not started within two seconds
        // of the spot is none)
        `script ${GAP_TRICK} {`,
        "    got = 0",
        "    started = 0",
        "    waited = 0",
        // (NeverScript's loop is `while { } repeat` - a `begin` is compiled as a name: no loop, its break outside one)
        "    GetArraySize <tricktexts>",
        "    names = <array_size>",
        "    while {",
        "        index = 0",
        "        while {",
        "            if (<index> < <names>) {",
        "                GetNumberOfTrickOccurrences TrickText=(<tricktexts> [<index>])",
        "                if (<Number_Of_Occurrences> > 0) {",
        "                    got = 1",
        "                }",
        "            } else {",
        "                break",
        "            }",
        "            index = (<index> + 1)",
        "        } repeat",
        "        if CurrentScorePotGreaterThan 0 {",
        "            started = 1",
        "        } else {",
        "            if (<started> = 1) {",
        "                break",
        "            }",
        "            if (<waited> > 120) {",
        "                break",
        "            }",
        "        }",
        "        waited = (<waited> + 1)",
        "        wait 1 gameframe",
        "    } repeat",
        "    if (<got> = 1) {",
        "        if ! IsInBail {",
        "            Obj_SpawnScript <gapscript>",
        "        }",
        "    }",
        "}",
    );
    return `${lines.join("\n")}\n`;
}

// THPS3's gap trick test (CheckGapTricks 0x00456140): a trick of the combo counts when its name contains the text,
// letters' case aside (0x00410340) - "50-50" is BS 50-50 and FS 50-50, "Nosegrind" BS / FS Nosegrind and Hang Ten
// Nosegrind. THUG2's GetNumberOfTrickOccurrences counts one name exactly: the career's watch is given every name of
// THUG2's tricks (thug2TrickNames) that contains the text, and the text itself.
export function gapTrickNames(text: string, trickNames: readonly string[]): string[] {
    const needle = text.toLowerCase();
    const out = [text];
    for (const n of trickNames) if (n.toLowerCase().includes(needle) && !out.includes(n)) out.push(n);
    return out;
}

// The names of THUG2's tricks: every `Name="..."` / `Name=%"..."` in its scripts that isn't a file's (an animation's
// path).
export function thug2TrickNames(qbs: Iterable<Uint8Array>): string[] {
    const NAME = c("Name");
    const names = new Set<string>();
    for (const data of qbs) {
        const b = Buffer.from(data);
        for (let k = 0; k + 11 <= b.length; k++) {
            if (b[k] !== 0x16 || b.readUInt32LE(k + 1) !== NAME || b[k + 5] !== 0x07) continue;
            if (b[k + 6] !== 0x1b && b[k + 6] !== 0x1c) continue;
            const length = b.readUInt32LE(k + 7);
            if (length < 2 || length > 64 || k + 11 + length > b.length) continue;
            const text = b.subarray(k + 11, k + 11 + length - 1).toString("latin1");
            if (!text.includes("\\") && !text.includes(".")) names.add(text);
        }
    }
    return [...names].sort();
}

// The scripts that end a gap by its start node's link: a statement calling EndGap without a GapID. THUG2's EndGap
// without one (RiderGapTracker::end_gap 0x00512770) ends only a gap started at a node that LINKS to the script's node,
// as THPS3's does (Foundry's TC's rail: TRGP_Gap_TrickSpot_Rail01 StartRailGap, Links=[Rail02], whose EndGap's
// gapscript is the trick spot's).
export function linkGapEnds(scripts: ReadonlyMap<number, Uint8Array>): Set<number> {
    const out = new Set<number>();
    for (const [name, code] of scripts) {
        let line: number[] = [];
        const ends = (): boolean => line.includes(c("EndGap")) && !line.includes(c("GapID"));
        for (const [, t, p] of qb.tokens(code, true)) {
            if (t === 0x01 || t === 0x02 || t === 0x00) {
                if (ends()) out.add(name);
                line = [];
            } else if (t === 0x16) {
                line.push(p.readUInt32LE(0));
            }
        }
        if (ends()) out.add(name);
    }
    return out;
}

// Which Got_ scripts the career copy of a level's scripts calls (a goal whose Got_ script no kept statement calls
// can't be completed - the record's per-goal list).
export function gotCalls(scripts: ReadonlyMap<number, Uint8Array>): Map<FlagGoal, number[]> {
    const out = new Map<FlagGoal, number[]>();
    for (const [name, code] of scripts) {
        const used = new Set<number>();
        for (const [, t, p] of qb.tokens(code, true)) if (t === 0x16) used.add(p.readUInt32LE(0));
        for (const [script, kind] of GOT_SCRIPTS) {
            if (!used.has(c(script))) continue;
            const list = out.get(kind) ?? [];
            list.push(name);
            out.set(kind, list);
        }
    }
    return out;
}

// --- THPS3's object variables ----------------------------------------------------------------------------------------

// THPS3's Obj_VarSet / Obj_VarInc / Obj_VarEQ / Obj_VarGT (an object's numbered counters: the scripted goals' counters -
// Foundry's valves, Canada's grommets, Suburbia's pumpkins, Airport's terrorists and flags, the ship's chicks) have no
// THUG2 command. The career keeps them as the object's tags (THUG2's SetTags / RemoveTags / GetSingleTag, the composite
// object's members - engine/objects/entity.cpp): counter <x> holding v is the tag thps3_var_<x>_<v> (none: 0), with
// thps3_var_<x>_nz while it isn't 0 and thps3_var_<x>_gt_<t> while it is more than a threshold a script tests. The
// values a level's scripts test are all small literals: a counter stops at one more than the largest (every test still
// comes out as THPS3's). Obj_VarSet / Obj_VarInc call the career .qb's scripts for the counter (thps3_career_var_set_<x>
// value=v, thps3_career_var_inc_<x>), run on the same object; the tests become GetSingleTag of its tag.
interface VarUse {
    eq: Set<number>;
    gt: Set<number>;
    set: Set<number>;
}

const VAR_SET = c("Obj_VarSet");
const VAR_INC = c("Obj_VarInc");
const VAR_EQ = c("Obj_VarEQ");
const VAR_GT = c("Obj_VarGT");

function argValue(toks: readonly scriptPort.Tok[], key: string): scriptPort.Tok | undefined {
    const at = toks.findIndex((t, k) => t.name() === c(key) && toks[k + 1]?.t === 0x07);
    return at < 0 ? undefined : toks[at + 2];
}

function intOf(t: scriptPort.Tok | undefined): number | null {
    return t !== undefined && (t.t === 0x17 || t.t === 0x18) ? t.p.readInt32LE(0) : null;
}

export class CareerVars {
    readonly used = new Map<string, VarUse>();
    private readonly text: (value: number) => string;

    constructor(text: (value: number) => string) {
        this.text = text;
    }

    // A counter's key: its number (var=0) or its global's name (var=VAR_GROMMET_COUNTER), lower case.
    keyOf(t: scriptPort.Tok | undefined): string | null {
        const n = intOf(t);
        if (n !== null) return String(n);
        if (t?.t === 0x16) return this.text(t.name()!).toLowerCase();
        return null;
    }

    private use(key: string): VarUse {
        let u = this.used.get(key);
        if (u === undefined) {
            u = { eq: new Set(), gt: new Set(), set: new Set() };
            this.used.set(key, u);
        }
        return u;
    }

    rewrites(): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
        const name = (text: string, i: number): scriptPort.Tok => scriptPort.nameTok(c(text), i);
        const out = new Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null>();
        out.set(VAR_SET, (toks) => {
            const key = this.keyOf(argValue(toks, "var"));
            const value = intOf(argValue(toks, "value"));
            if (key === null || value === null) return null;
            this.use(key).set.add(value);
            const i = toks[0]!.i;
            return [
                name(`thps3_career_var_set_${key}`, i),
                name("value", i),
                new scriptPort.Tok(0x07, Buffer.alloc(0), i),
                new scriptPort.Tok(0x17, toks.find((t) => intOf(t) === value && t !== toks[0])!.p, i),
            ];
        });
        out.set(VAR_INC, (toks) => {
            const key = this.keyOf(argValue(toks, "var"));
            if (key === null) return null;
            this.use(key);
            return [name(`thps3_career_var_inc_${key}`, toks[0]!.i)];
        });
        for (const [command, gt] of [
            [VAR_EQ, false],
            [VAR_GT, true],
        ] as const) {
            out.set(command, (toks) => {
                const key = this.keyOf(argValue(toks, "var"));
                const value = intOf(argValue(toks, "value"));
                if (key === null || value === null) return null;
                const i = toks[0]!.i;
                if (gt) {
                    this.use(key).gt.add(value);
                    return [name("GetSingleTag", i), name(`thps3_var_${key}_gt_${value}`, i)];
                }
                this.use(key).eq.add(value);
                if (value === 0)
                    return [
                        new scriptPort.Tok(0x39, Buffer.alloc(0), i),
                        name("GetSingleTag", i),
                        name(`thps3_var_${key}_nz`, i),
                    ];
                return [name("GetSingleTag", i), name(`thps3_var_${key}_${value}`, i)];
            });
        }
        return out;
    }

    // The counters' scripts (NeverScript) for the career's .qb.
    helpersNs(): string {
        const lines: string[] = [];
        for (const [key, u] of [...this.used].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
            const top = Math.max(0, ...u.eq, ...u.set, ...[...u.gt].map((t) => t + 1)) + 1;
            const values = Array.from({ length: top }, (_, k) => k + 1);
            const gts = [...u.gt].sort((a, b) => a - b);
            const tags = [
                `thps3_var_${key}_nz`,
                ...values.map((v) => `thps3_var_${key}_${v}`),
                ...gts.map((t) => `thps3_var_${key}_gt_${t}`),
            ];
            lines.push(`script thps3_career_var_set_${key} {`, `    RemoveTags tags=[${tags.join(" ")}]`);
            lines.push(`    if (<value> > ${top}) {`, `        value = ${top}`, "    }");
            lines.push("    if (<value> > 0) {", `        SetTags thps3_var_${key}_nz=1`, "    }");
            for (const v of values)
                lines.push(`    if (<value> = ${v}) {`, `        SetTags thps3_var_${key}_${v}=1`, "    }");
            for (const t of gts)
                lines.push(`    if (<value> > ${t}) {`, `        SetTags thps3_var_${key}_gt_${t}=1`, "    }");
            lines.push("}", `script thps3_career_var_inc_${key} {`, "    v = 0");
            for (const v of values)
                lines.push(`    if GetSingleTag thps3_var_${key}_${v} {`, `        v = ${v}`, "    }");
            lines.push(`    thps3_career_var_set_${key} value=(<v> + 1)`, "}");
        }
        return lines.length ? `${lines.join("\n")}\n` : "";
    }
}

// Every counter the script files name (Obj_VarSet / Obj_VarInc var=...): its scripts' names, for the translator's
// `provided` (made before the level's own are known).
export function varHelperNames(sources: readonly scriptPort.Source[]): number[] {
    const keys = new Set<string>();
    for (const s of sources) {
        const vars = new CareerVars((v) => s.names.get(v) ?? `#${v.toString(16)}`);
        for (const toks of s.scripts.values()) {
            toks.forEach((t, k) => {
                if (t.name() !== VAR_SET && t.name() !== VAR_INC) return;
                let end = k + 1;
                while (end < toks.length && !EOL.has(toks[end]!.t)) end++;
                const key = vars.keyOf(argValue(toks.slice(k, end), "var"));
                if (key !== null) keys.add(key);
            });
        }
    }
    return [...keys].flatMap((k) => [c(`thps3_career_var_set_${k}`), c(`thps3_career_var_inc_${k}`)]);
}

// --- THPS3's peds with goals of their own (round CAREER3c) -------------------------------------------------------------

// Some of THPS3's scripted goals complete only in a ped's own script (Canada's bully: AJC_Can_Script_Snowball_Bully sets
// the exception handler AJC_Can_Script_Goal_Finished, which calls Got_Scripted1; Suburbia's TRG_Ped_ThinMan_Axe,
// Airport's family - ajc / alf / cpf_scripts.qb). The free-skate port makes THPS3's peds THUG2's ped AI (thps3_levels.ts
// pedestrian()), so those scripts never run there. The rule: in the career, a ped keeps its own THPS3 TriggerScript when
// that script - through what it runs (calls, gotos, spawned scripts, exception handlers: any script it names), the
// peds it creates and the peds it sends an exception to (their own scripts, which then run) - reaches a goal's Got_
// script. Read over the career copy's translated scripts (what would run), not THPS3's.

// The statements' commands that start another ped's script running: Create name=<ped> (the ped made, its
// TriggerScript run) and SendException <ex> name=<ped> (the handler its script set runs).
const STARTS_PED = new Set(["Create", "SendException"].map(c));

// Per script: the scripts it names (any name that is a translated script) and the peds its Create / SendException
// statements name.
function scriptEdges(
    scripts: ReadonlyMap<number, Uint8Array>,
    peds: ReadonlyMap<number, number>,
): Map<number, { scripts: Set<number>; peds: Set<number>; names: Set<number> }> {
    const out = new Map<number, { scripts: Set<number>; peds: Set<number>; names: Set<number> }>();
    for (const [name, code] of scripts) {
        const e = { scripts: new Set<number>(), peds: new Set<number>(), names: new Set<number>() };
        let line: number[] = [];
        const flush = (): void => {
            // (the command: the statement's first name - after an `if` / `not` it is the first name too)
            if (line.length && STARTS_PED.has(line[0]!)) for (const v of line) if (peds.has(v)) e.peds.add(v);
            line = [];
        };
        for (const [, t, p] of qb.tokens(code, true)) {
            if (EOL.has(t)) {
                flush();
                continue;
            }
            if (t !== 0x16) continue;
            const v = p.readUInt32LE(0);
            line.push(v);
            e.names.add(v);
            if (scripts.has(v)) e.scripts.add(v);
        }
        flush();
        out.set(name, e);
    }
    return out;
}

// The peds (THPS3 node names) whose own TriggerScript reaches a Got_ script (the rule above). `peds`: node name -> its
// THPS3 TriggerScript; `scripts`: the translated scripts of a run with those scripts among the roots.
export function goalPeds(scripts: ReadonlyMap<number, Uint8Array>, peds: ReadonlyMap<number, number>): number[] {
    const edges = scriptEdges(scripts, peds);
    const got = new Set([...GOT_SCRIPTS.keys()].map(c));
    const reaches = new Map<number, boolean>();
    const visit = (start: number): boolean => {
        // (a breadth-first walk from the script: scripts named, peds started)
        const seen = new Set<number>([start]);
        const todo = [start];
        while (todo.length) {
            const s = todo.pop()!;
            const e = edges.get(s);
            if (e === undefined) continue;
            for (const v of e.names) if (got.has(v)) return true;
            const next = [...e.scripts, ...[...e.peds].map((p) => peds.get(p)!)];
            for (const n of next) {
                if (seen.has(n)) continue;
                seen.add(n);
                todo.push(n);
            }
        }
        return false;
    };
    const out: number[] = [];
    for (const [ped, script] of peds) {
        let r = reaches.get(script);
        if (r === undefined) {
            r = visit(script);
            reaches.set(script, r);
        }
        if (r) out.push(ped);
    }
    return out;
}

// The animations (their names' checksums) the scripts a ped runs play: every name after `Anim =` up to the
// statement's next `key =` (a random choice lists several: `Anim = t2f Punch t2e push`). `roots`: the peds' scripts.
export function pedAnims(scripts: ReadonlyMap<number, Uint8Array>, roots: readonly number[]): Set<number> {
    const anim = c("Anim");
    const out = new Set<number>();
    const seen = new Set<number>();
    const todo = [...roots];
    while (todo.length) {
        const s = todo.pop()!;
        if (seen.has(s)) continue;
        seen.add(s);
        const code = scripts.get(s);
        if (code === undefined) continue;
        const toks = [...qb.tokens(code, true)];
        for (let i = 0; i < toks.length; i++) {
            const [, t, p] = toks[i]!;
            if (t !== 0x16) continue;
            const v = p.readUInt32LE(0);
            if (scripts.has(v)) todo.push(v);
            if (v !== anim || toks[i + 1]?.[1] !== 0x07) continue;
            for (let k = i + 2; k < toks.length; k++) {
                const [, tk, pk] = toks[k]!;
                if (EOL.has(tk)) break;
                if (tk !== 0x16) continue;
                if (toks[k + 1]?.[1] === 0x07) break;
                out.add(pk.readUInt32LE(0));
            }
        }
    }
    return out;
}

// The cut scenes' commands the career copy keeps (round SUBHOUSES; core's script_port leaves them out of every level
// script - LEFT_OUT: free skate starts no cameras and never stops the skater): THPS3's goal sequences play a level
// camera with the skater paused - Foundry's foreman (CJR_Foun_Soaker_Chain_Move: PauseSkaters, PlaySkaterCamAnim
// Cam_Soaker_Crane then Cam_Soaker_Dive while the crane drops him into the tank). Their cameras are in the level's
// .bsp as the goals' are (thps3_cameras.ts), written and loaded by the career's LoadCameras; cameraRewrites makes the
// names THPS3 writes as strings THUG2's checksums. And THPS3's messages (MESSAGE_COMMANDS, messageRewrite).
export const CAMERA_COMMANDS: readonly string[] = [
    "PlaySkaterCamAnim",
    "SetSkaterCamAnimSkippable",
    "KillSkaterCamAnim",
    "SkaterCamAnimFinished",
    "SkaterCamAnimHeld",
];
export const CAREER_KEPT: readonly string[] = [
    ...CAMERA_COMMANDS,
    "PauseSkaters",
    "UnPauseSkaters",
    ...MESSAGE_COMMANDS,
];

// `Name = "<camera>"` (THPS3's string) -> `Name = <camera>` (THUG2's PlaySkaterCamAnim and the others read a checksum);
// the names go into `cameras` (the ones the level's .bsp has are written and loaded - cmdConvert).
export function cameraRewrites(cameras: Set<string>): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    const rewrite = (toks: scriptPort.Tok[]): scriptPort.Tok[] =>
        toks.map((t, k) => {
            const key = toks[k - 2];
            if (
                (t.t === 0x1b || t.t === 0x1c) &&
                toks[k - 1]?.t === 0x07 &&
                key?.t === 0x16 &&
                key.name() === c("Name")
            ) {
                const text = t.p.toString("latin1").replace(/\0+$/, "");
                cameras.add(text);
                return scriptPort.nameTok(c(text), t.i);
            }
            return t;
        });
    return new Map(CAMERA_COMMANDS.map((m) => [c(m), rewrite]));
}

// The animation commands a career ped's own script keeps (core's script_port leaves them out of every level script -
// LEFT_OUT: the free-skate peds are THUG2's ped AI, with THUG2's animations): run by THPS3's own people, whose sets'
// animations the career loads under THPS3's names (Thps3Peds.careerSetScript).
export const PED_ANIM_COMMANDS: readonly string[] = [
    "Obj_PlayAnim",
    "Obj_WaitAnimFinished",
    "Obj_CycleAnim",
    "Obj_SetAnimCycleMode",
];

// A statement naming an animation (`Anim = <name>`, every name of a random choice) the career's peds' sets haven't is
// left out: THUG2 crashes playing an animation its object hasn't loaded (thps3_peds.ts, 0x00482BA0). `available`: the
// sets' animations (Thps3Peds.setAnimNames).
export function animRewrites(
    available: ReadonlySet<number>,
): Map<number, (toks: scriptPort.Tok[]) => scriptPort.Tok[] | null> {
    const anim = c("Anim");
    const check = (toks: scriptPort.Tok[]): scriptPort.Tok[] | null => {
        for (let i = 0; i < toks.length; i++) {
            if (toks[i]!.name() !== anim || toks[i + 1]?.t !== 0x07) continue;
            for (let k = i + 2; k < toks.length; k++) {
                const t = toks[k]!;
                if (t.t !== 0x16) continue;
                if (toks[k + 1]?.t === 0x07) break;
                if (!available.has(t.name()!)) return null;
            }
        }
        return toks;
    };
    return new Map(["Obj_PlayAnim", "Obj_CycleAnim"].map((command) => [c(command), check]));
}
