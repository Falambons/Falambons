import { replayRun } from "./game-rules.ts";

Deno.test("replays food score deterministically", () => {
  const first = replayRun(8284, ["right"]);
  const second = replayRun(8284, ["right"]);
  if (first.score !== 1 || first.terminal !== "active") {
    throw new Error("Expected the seeded first move to collect one food");
  }
  if (JSON.stringify(first) !== JSON.stringify(second)) {
    throw new Error("The same seed and input must produce the same replay");
  }
});

Deno.test("accepts a game-over only at the collision step", () => {
  const result = replayRun(1, Array(11).fill("right"));
  if (result.score !== 0 || result.terminal !== "collision") {
    throw new Error("Expected the snake to collide with the right wall");
  }
  let rejected = false;
  try {
    replayRun(1, [...Array(11).fill("right"), "right"]);
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("Input after collision must be rejected");
});

Deno.test("rejects an immediate reverse direction", () => {
  let rejected = false;
  try {
    replayRun(1, ["left"]);
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("A reverse direction must be rejected");
});
