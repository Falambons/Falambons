export type Direction = "up" | "down" | "left" | "right";

type Point = { x: number; y: number };

export type ReplayResult = {
  score: number;
  durationSeconds: number;
  terminal: "active" | "collision" | "win";
};

const SIZE = 20;
const DIRECTIONS: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  if (state === 0) state = 0x6d2b79f5;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

function nextFood(snake: Point[], random: () => number): Point | null {
  const free: Point[] = [];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (!snake.some((point) => point.x === x && point.y === y)) {
        free.push({ x, y });
      }
    }
  }
  return free.length ? free[Math.floor(random() * free.length)] : null;
}

function tickInterval(score: number): number {
  return Math.max(65, 140 - Math.floor(score / 5) * 8);
}

export function replayRun(seed: number, moves: Direction[]): ReplayResult {
  if (!Number.isSafeInteger(seed) || seed < 1 || seed > 0xffffffff) {
    throw new Error("Invalid run seed");
  }
  if (!Array.isArray(moves) || moves.length > 5000) {
    throw new Error("Run input log is invalid or too long");
  }

  const random = seededRandom(seed);
  let snake: Point[] = [{ x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }];
  let direction: Direction = "right";
  let food = nextFood(snake, random);
  let score = 0;
  let activeMilliseconds = 0;
  let terminal: ReplayResult["terminal"] = "active";

  for (let index = 0; index < moves.length; index++) {
    const nextDirection = moves[index];
    if (!Object.hasOwn(DIRECTIONS, nextDirection)) {
      throw new Error("Run input log contains an invalid direction");
    }
    const currentVector = DIRECTIONS[direction];
    const nextVector = DIRECTIONS[nextDirection];
    if (nextVector.x === -currentVector.x && nextVector.y === -currentVector.y) {
      throw new Error("Run input log contains a reverse direction");
    }

    activeMilliseconds += tickInterval(score);
    direction = nextDirection;
    const head = {
      x: snake[0].x + DIRECTIONS[direction].x,
      y: snake[0].y + DIRECTIONS[direction].y,
    };
    const eating = food !== null && head.x === food.x && head.y === food.y;
    const body = eating ? snake : snake.slice(0, -1);
    const collision = head.x < 0 || head.x >= SIZE || head.y < 0 ||
      head.y >= SIZE || body.some((point) => point.x === head.x && point.y === head.y);

    if (collision) {
      if (index !== moves.length - 1) {
        throw new Error("Run input continues after a collision");
      }
      terminal = "collision";
      break;
    }

    snake.unshift(head);
    if (eating) {
      score++;
      food = nextFood(snake, random);
      if (!food) {
        if (index !== moves.length - 1) {
          throw new Error("Run input continues after a win");
        }
        terminal = "win";
      }
    } else {
      snake.pop();
    }

    if (terminal === "win") break;
  }

  return {
    score,
    durationSeconds: Math.floor(activeMilliseconds / 1000),
    terminal,
  };
}
