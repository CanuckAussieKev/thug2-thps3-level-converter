import assert from "node:assert/strict";
import { test } from "node:test";
import { checksum } from "thug2-level-converter-core/level_port/qb.ts";
import * as pause from "./thps3_pause.ts";

test("(round FSMENUS) the menus THPS3's SwitchToMenu shows and their flags; no free-skate pause list is made", () => {
    assert.deepEqual(
        [...pause.SWITCHED_MENUS].map(([k, flags]) => [k, [...flags]]),
        [
            [checksum("game_menu"), []],
            [checksum("end_run_menu"), ["end_run"]],
            [checksum("stats_menu"), ["stats"]],
            [checksum("savegame_yesno_menu"), ["save", "end_run"]],
        ],
    );
    // (round FSMENUS, D-189) the free-skate lists' evaluation is gone: THUG2's pause menu outside a career
    assert.deepEqual(Object.keys(pause), ["SWITCHED_MENUS"]);
});
