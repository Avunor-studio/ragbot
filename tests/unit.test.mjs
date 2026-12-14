import assert from "node:assert/strict";
import test from "node:test";
import { chunkDocumentText } from "../src/lib/chunker.ts";
import { detectCampusCard, rewriteCollegeQuery } from "../src/lib/query-rewrite.ts";
import { checkRateLimit } from "../src/lib/rate-limit.ts";

test("chunkDocumentText splits multi-paragraph text with overlap", () => {
  const paraA = "Admission eligibility requires 10+2 with Physics and Mathematics. ".repeat(10);
  const paraB = "Scholarship waivers range from 25% to 50% based on JET rank. ".repeat(10);
  const chunks = chunkDocumentText(`${paraA}\n\n${paraB}`, {
    chunkSize: 500,
    overlap: 80,
  });

  assert.ok(chunks.length >= 2, "Should split long content into multiple chunks");
  assert.equal(chunks[0].index, 0);
  assert.equal(chunks[1].index, 1);
  assert.ok(chunks[0].content.includes("Admission eligibility"));
  assert.ok(chunks[chunks.length - 1].content.includes("Scholarship waivers"));
});

test("rewriteCollegeQuery handles greetings, follow-ups, Hinglish/Kannada, and profile context", () => {
  const greet = rewriteCollegeQuery("Namaskara!", []);
  assert.equal(greet.isGreeting, true);

  const followup = rewriteCollegeQuery("What about scholarships for it?", [
    { role: "user", content: "Tell me about B.Tech CSE Gen AI program" },
    { role: "assistant", content: "B.Tech CSE (Gen AI) is a 4-year program..." },
  ]);
  assert.equal(followup.isGreeting, false);
  assert.ok(followup.searchQuery.includes("B.Tech CSE Gen AI"));
  assert.ok(followup.expandedQuery.includes("scholarship"));
  assert.equal(followup.suggestedCard, "fees");

  const kannadaStyle = rewriteCollegeQuery("hostel fees yestu?", []);
  assert.ok(kannadaStyle.expandedQuery.includes("hostel"));
  assert.ok(kannadaStyle.expandedQuery.includes("fees"));

  const personalized = rewriteCollegeQuery("When is my bus timing?", [], {
    department: "CSE (Gen AI)",
    commuteMode: "day_scholar_bus",
  });
  assert.ok(personalized.searchQuery.includes("college bus transport"));
  assert.equal(personalized.suggestedCard, "bus");
});

test("detectCampusCard identifies bus, fees, and calendar intents", () => {
  assert.equal(detectCampusCard("Bus route from Silk Board to Kanakapura"), "bus");
  assert.equal(detectCampusCard("Annual tuition fee structure"), "fees");
  assert.equal(detectCampusCard("When is the next JET exam date and academic calendar?"), "calendar");
  assert.equal(detectCampusCard("Who is the Dean of FET?"), null);
});

test("checkRateLimit enforces sliding window limits", () => {
  const key = `unit-test-${Date.now()}`;
  const r1 = checkRateLimit(key, 2, 60_000);
  const r2 = checkRateLimit(key, 2, 60_000);
  const r3 = checkRateLimit(key, 2, 60_000);

  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);
  assert.equal(r3.allowed, false);
  assert.ok(r3.retryAfterSeconds >= 1);
});
