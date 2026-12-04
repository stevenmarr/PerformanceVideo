import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CANVAS_SHORTCUTS, REVIEW_TABS, SHOW_NAV, featureMoves, reviewFromKey } from "./workspace.ts";

describe("design workspace", () => {
  it("maps the number keys to the review tabs in order", () => {
    assert.deepEqual(
      ["1", "2", "3", "4", "5", "6"].map((key) => reviewFromKey(key)),
      ["draw", "patch", "pull", "network", "signal", "check"],
    );
    assert.equal(reviewFromKey("7"), null);
    assert.equal(reviewFromKey("p"), null);
  });

  it("names the nav in the order a show is opened", () => {
    assert.deepEqual(
      SHOW_NAV.map((item) => item.label),
      ["Shows", "Design", "Catalog"],
    );
  });

  it("gives every review tab a label and a shortcut", () => {
    assert.equal(new Set(REVIEW_TABS.map((tab) => tab.key)).size, REVIEW_TABS.length);
    for (const tab of REVIEW_TABS) {
      assert.ok(tab.label.length > 1);
      assert.ok(tab.hint.length > 1);
    }
  });

  it("records a before and after home for every moved feature", () => {
    const moves = featureMoves();
    assert.ok(moves.length >= 20);
    for (const move of moves) {
      assert.ok(move.feature.length > 1);
      assert.ok(move.before.length > 1);
      assert.ok(move.after.length > 1);
      assert.notEqual(move.before, move.after);
    }
    const features = moves.map((move) => move.feature);
    for (const name of ["Patch sheet", "IP and VLAN", "Unit ID, IP, notes", "Show list", "Admin"]) {
      assert.ok(features.includes(name), name);
    }
  });

  it("documents save, undo, and the gear search", () => {
    const actions = CANVAS_SHORTCUTS.map((item) => item.action).join(" ");
    assert.match(actions, /Save/);
    assert.match(actions, /Undo/);
    assert.match(actions, /gear search/);
  });
});
