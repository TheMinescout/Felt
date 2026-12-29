import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extractKeywords, interpretNote, noteSignals } from "./notes.ts";

describe("extractKeywords", () => {
  it("keeps the words that carry meaning, in the order written", () => {
    const keywords = extractKeywords("Wore the merino crew, still cold in the wind.");
    assert.deepEqual(keywords, ["merino", "crew", "cold", "wind"]);
  });

  it("drops filler words and one- or two-letter noise", () => {
    const keywords = extractKeywords("it was a bit too warm at the bus stop");
    assert.ok(!keywords.includes("was"));
    assert.ok(!keywords.includes("the"));
    assert.ok(!keywords.includes("a"));
    assert.ok(keywords.includes("warm"));
    assert.ok(keywords.includes("bus"));
  });

  it("does not repeat a plural next to its singular", () => {
    const keywords = extractKeywords("rain shell and rain shells, wet");
    assert.deepEqual(
      keywords.filter((word) => word.startsWith("shell")),
      ["shell"],
    );
  });

  it("caps the list", () => {
    const note = "merino fleece chinos boots beanie gloves scarf socks layers";
    assert.equal(extractKeywords(note, 4).length, 4);
  });

  it("has nothing to say about an empty or stopword-only note", () => {
    assert.deepEqual(extractKeywords(""), []);
    assert.deepEqual(extractKeywords("it was just the same as it was"), []);
  });
});

describe("noteSignals", () => {
  it("reads comfort signals from ordinary words", () => {
    assert.deepEqual(noteSignals("Freezing in the wind, then rain."), ["cold", "wet", "windy"]);
  });

  it("finds a comfortable day", () => {
    assert.deepEqual(noteSignals("Honestly perfect, just right."), ["comfortable"]);
  });

  it("does not invent a signal", () => {
    assert.deepEqual(noteSignals("Walked to the shop."), []);
  });
});

describe("interpretNote", () => {
  it("summarizes without any AI, on every device", () => {
    const result = interpretNote("Wore the merino crew, still cold in the wind.");
    assert.deepEqual(result.signals, ["cold", "windy"]);
    assert.match(result.summary, /^Sounds cold and windy\. Keywords: /);
    assert.match(result.summary, /merino/);
  });

  it("is deterministic", () => {
    const note = "Rain all day, the shell was perfect.";
    assert.deepEqual(interpretNote(note), interpretNote(note));
  });

  it("returns an empty reading for an empty note", () => {
    assert.deepEqual(interpretNote("   "), { keywords: [], signals: [], summary: "" });
  });

  it("never emits undefined or NaN", () => {
    const summary = interpretNote("Test 42 3 7").summary;
    assert.doesNotMatch(summary, /undefined|NaN/);
  });
});
