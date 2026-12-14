import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getScratchHeaderTextColor,
  normalizeStatsStyle,
  resolveMatchedStatsStyle,
  type NormalizedStatsStyle,
  type StatsBackgroundStyle,
} from "@/lib/statsStyleShared";

const image = (imageUrl: string) => ({ mode: "image", imageUrl }) as StatsBackgroundStyle;

/** Two very different outfits, stored the way the editor saves them: every field filled in. */
const host = (overrides: Partial<NormalizedStatsStyle> = {}) =>
  normalizeStatsStyle({
    background: image("/blackjack-page.png"),
    containerBackground: image("/blackjack-container.png"),
    elementBackground: image("/blackjack-element.png"),
    headerTextColor: "#ffffff",
    fontColor: "#1209ff",
    fontStyle: "serif",
    leaderboardSize: 7,
    pieChartColors: ["#111111", "#222222"],
    barChartProfitColor: "#333333",
    wheelLayout: "fortune",
    scratchBackground: image("/scratch-page.png"),
    scratchContainerBackground: image("/scratch-container.png"),
    scratchElementBackground: image("/scratch-element.png"),
    scratchFontColor: "#00ff00",
    scratchFontStyle: "mono",
    scratchLeaderboardSize: 50,
    scratchChartCardsColor: "#aaaaaa",
    scratchChartWinsColor: "#bbbbbb",
    scratchChartValueColor: "#cccccc",
    scratchLeaderboardTableBackground: image("/scratch-table.png"),
    scratchLeaderboardTableHeaderBackground: image("/scratch-header.png"),
    scratchLeaderboardTabActiveTextColor: "#dddddd",
    ...overrides,
  });

describe("match all pages", () => {
  it("stays off for styles saved before the switch existed", () => {
    const style = host();
    assert.equal(style.matchAllPages, false);
    assert.deepEqual(resolveMatchedStatsStyle(style), style);
    assert.equal(getScratchHeaderTextColor(style), "#00ff00");
  });

  it("dresses the other pages like Blackjack", () => {
    const style = resolveMatchedStatsStyle(host({ matchAllPages: true }));
    assert.deepEqual(style.scratchBackground, style.background);
    assert.deepEqual(style.scratchContainerBackground, style.containerBackground);
    assert.deepEqual(style.scratchElementBackground, style.elementBackground);
    assert.equal(style.scratchFontColor, "#1209ff");
    assert.equal(style.scratchFontStyle, "serif");
    assert.equal(style.scratchLeaderboardSize, 7);
    assert.equal(style.scratchChartCardsColor, "#111111");
    assert.equal(style.scratchChartWinsColor, "#222222");
    assert.equal(style.scratchChartValueColor, "#333333");
    assert.equal(getScratchHeaderTextColor(style), "#ffffff");
    assert.equal(style.wheelLayout, "classic");
  });

  it("never draws the Blackjack font colour on a Scratch table background", () => {
    const style = resolveMatchedStatsStyle(host({ matchAllPages: true }));
    assert.deepEqual(style.scratchLeaderboardTableBackground, style.elementBackground);
  });

  it("leaves settings without a Blackjack twin to the host", () => {
    const saved = host({ matchAllPages: true });
    const style = resolveMatchedStatsStyle(saved);
    assert.deepEqual(style.scratchLeaderboardTableHeaderBackground, saved.scratchLeaderboardTableHeaderBackground);
    assert.equal(style.scratchLeaderboardTabActiveTextColor, "#dddddd");
    assert.deepEqual(style.fortune, saved.fortune);
  });

  it("gives every page its own clothes back when switched off", () => {
    const saved = host({ matchAllPages: true });
    resolveMatchedStatsStyle(saved);
    const off = normalizeStatsStyle({ ...saved, matchAllPages: false });
    assert.deepEqual(resolveMatchedStatsStyle(off), host());
  });

  it("copes with a pie chart that only has one colour", () => {
    const style = resolveMatchedStatsStyle(host({ matchAllPages: true, pieChartColors: ["#123456"] }));
    assert.equal(style.scratchChartCardsColor, "#123456");
    assert.match(style.scratchChartWinsColor, /^#[0-9a-f]{6}$/);
  });
});
