export type Grade = {
  correct: boolean;
  /** Indices of answer words the user did not get. */
  missed: number[];
  /** Indices of the user's words that do not belong. */
  wrong: number[];
  /** The user's words as typed, split on whitespace. */
  shown: string[];
};

const ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SCALES: [number, string][] = [
  [1_000_000_000, "billion"],
  [1_000_000, "million"],
  [1_000, "thousand"],
  [100, "hundred"],
];

function numberWords(n: number): string[] {
  if (n < 20) return [ONES[n]];
  if (n < 100) return n % 10 ? [TENS[Math.floor(n / 10)], ONES[n % 10]] : [TENS[n / 10]];
  for (const [size, name] of SCALES) {
    if (n >= size) {
      const rest = n % size;
      return [...numberWords(Math.floor(n / size)), name, ...(rest ? numberWords(rest) : [])];
    }
  }
  return [String(n)];
}

// One written word becomes the tokens that are compared. Case, punctuation and
// apostrophes drop out, hyphens split, and whole numbers become English words.
// Decimals and numbers glued to letters stay as written.
function tokens(word: string): string[] {
  // Most words need no number expansion or splitting.
  if (/^[A-Za-z]+$/.test(word)) return [word.toLowerCase()];
  return word
    .toLowerCase()
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .replace(/%/g, " percent ")
    .split(/[\s-]+/)
    .flatMap((part) => {
      // Preserve decimal points between digits, but ignore sentence punctuation.
      const decimal = part.match(/^[^a-z0-9]*(\d+\.\d+)[^a-z0-9]*$/);
      if (decimal) return [decimal[1]];
      const bare = part.replace(/[^a-z0-9]/g, "");
      if (!bare) return [];
      if (/^\d+$/.test(bare) && bare.length <= 12) return numberWords(Number(bare));
      return [bare];
    });
}

const splitWords = (text: string) => text.trim().split(/\s+/).filter(Boolean);

export function grade(answer: string, input: string): Grade {
  const shown = splitWords(input);
  if (answer === input) return { correct: true, missed: [], wrong: [], shown };
  const A = splitWords(answer).flatMap((w, i) => tokens(w).map((t) => ({ t, i })));
  const U = shown.flatMap((w, j) => tokens(w).map((t) => ({ t, j })));

  // The original traceback always matches an equal prefix. Only align the remainder.
  let start = 0;
  while (start < A.length && start < U.length && A[start].t === U[start].t) start++;
  if (start === A.length || start === U.length) {
    const missed = [...new Set(A.slice(start).map((a) => a.i))];
    const wrong = [...new Set(U.slice(start).map((u) => u.j))];
    return { correct: !missed.length && !wrong.length, missed, wrong, shown };
  }
  A.splice(0, start);
  U.splice(0, start);
  // Longest common subsequence over tokens.
  const n = A.length;
  const k = U.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(k + 1));
  for (let x = n - 1; x >= 0; x--) {
    for (let y = k - 1; y >= 0; y--) {
      dp[x][y] = A[x].t === U[y].t ? dp[x + 1][y + 1] + 1 : Math.max(dp[x + 1][y], dp[x][y + 1]);
    }
  }
  const matchedA = new Set<number>();
  const matchedU = new Set<number>();
  for (let x = 0, y = 0; x < n && y < k; ) {
    if (A[x].t === U[y].t) {
      matchedA.add(x++);
      matchedU.add(y++);
    } else if (dp[x + 1][y] >= dp[x][y + 1]) x++;
    else y++;
  }

  const missed = [...new Set(A.filter((_, x) => !matchedA.has(x)).map((a) => a.i))];
  const wrong = [...new Set(U.filter((_, y) => !matchedU.has(y)).map((u) => u.j))];
  return { correct: missed.length === 0 && wrong.length === 0, missed, wrong, shown };
}

/** First letter and length of every word: `I_ b_____ a s_____`. */
export function hintFor(answer: string): string {
  return splitWords(answer)
    .map((word) =>
      word
        .split("-")
        .map((part) => {
          let first = true;
          return part.replace(/[A-Za-z]/g, (c) => (first ? ((first = false), c) : "_"));
        })
        .join("-"),
    )
    .join(" ");
}

/** Keeps what the user got right from the start and adds the answer's next word. */
export function nextWordInput(answer: string, input: string): string {
  const words = splitWords(answer);
  const A = words.flatMap((w, i) => tokens(w).map((t) => ({ t, i })));
  const U = splitWords(input).flatMap(tokens);
  let m = 0;
  while (m < A.length && m < U.length && A[m].t === U[m]) m++;
  if (m === A.length) return m === U.length ? input : `${words.join(" ")} `;
  return `${words.slice(0, A[m].i + 1).join(" ")} `;
}

function maskWords(answer: string) {
  return splitWords(answer)
    .map((word) => word.replace(/[^A-Za-z0-9'-]/g, "").replace(/^[-']+|[-']+$/g, ""))
    .filter(Boolean);
}

/** How long each word is, without giving any letter away: `* *** *****`. */
export function lengthMask(answer: string): string {
  return maskWords(answer).join(" ").replace(/[A-Za-z0-9]/g, "*");
}

type InputRun = { text: string; state: "correct" | "wrong" | "neutral" };

// 정답을 화면에 복사하지 않고, 입력한 원문 그대로 같은 색끼리 묶는다.
export function liveInput(answer: string, input: string): InputRun[] {
  const expected = answer.toLowerCase().split(/[\s-]+/).map(w => w.replace(/[^a-z0-9]/g, "")).filter(Boolean);
  const runs: InputRun[] = [];
  let word = 0, letter = 0;
  for (const c of input) {
    let state: InputRun["state"] = "neutral";
    if (/^[a-z0-9]$/i.test(c)) {
      state = expected[word]?.[letter] === c.toLowerCase() ? "correct" : "wrong";
      letter++;
    } else if (/[\s-]/.test(c)) {
      if (letter) {
        if (letter < expected[word]?.length) state = "wrong";
        word++;
        letter = 0;
      }
    } else if (/\p{L}|\p{N}/u.test(c)) {
      state = "wrong";
    }
    const last = runs.at(-1);
    if (last?.state === state) last.text += c;
    else runs.push({ text: c, state });
  }
  return runs;
}

// 삭제는 항상 허용한다. 붙여넣기와 중간 수정은 새로 삽입한 부분만 검사한다.
export function acceptedEdit(answer: string, previous: string, next: string, caret: number) {
  const suffix = next.slice(caret);
  const oldEnd = previous.endsWith(suffix) ? previous.length - suffix.length : previous.length;
  let start = 0;
  while (start < caret && start < oldEnd && previous[start] === next[start]) start++;
  if (start === caret) return { value: next, caret };
  let offset = 0;
  for (const run of liveInput(answer, next.slice(0, caret))) {
    if (run.state === "wrong" && offset + run.text.length > start) {
      const stop = Math.max(start, offset);
      if (stop === start) return { value: previous, caret: start };
      return { value: next.slice(0, stop) + suffix, caret: stop };
    }
    offset += run.text.length;
  }
  return { value: next, caret };
}
