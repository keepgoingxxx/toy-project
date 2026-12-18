import { describe, expect, test } from "vitest";

import { grade, hintFor, lengthMask, liveInput, acceptedEdit, nextWordInput } from "./grading";

describe("grade", () => {
  test.each([
    ["대소문자", "It blocks a signal.", "it BLOCKS a Signal"],
    ["문장 부호", "Well, I know.", "Well I know"],
    ["아포스트로피", "Caffeine doesn't help.", "Caffeine doesnt help"],
    ["여러 칸 띄어쓰기", "I know so many.", "  I   know so    many "],
    ["하이픈을 띄어 쓴 말", "The two-minute rule.", "The two minute rule"],
    ["아라비아 숫자로 쓴 수", "This takes about twenty minutes.", "This takes about 20 minutes"],
    ["영어 단어로 쓴 수", "About 30 different varieties.", "About thirty different varieties"],
    ["하이픈으로 이은 수", "It was 45 million.", "It was forty-five million"],
    ["큰 수", "Transfer of 3000 dollars.", "Transfer of three thousand dollars"],
    ["퍼센트", "You will earn 10% of it.", "you will earn ten percent of it"],
  ])("%s는 채점에 영향을 주지 않는다", (_rule, answer, input) => {
    expect(grade(answer, input).correct).toBe(true);
  });

  test("철자가 한 글자라도 다르면 틀리고, 틀린 단어와 놓친 단어를 알려 준다", () => {
    expect(grade("It makes you feel tired.", "it makes you fill tired")).toEqual({
      correct: false,
      missed: [3],
      wrong: [3],
      shown: ["it", "makes", "you", "fill", "tired"],
    });
  });

  test("축약형은 들은 그대로 써야 한다", () => {
    const result = grade("Caffeine doesn't help.", "Caffeine does not help");
    expect(result.correct).toBe(false);
    expect(result.missed).toEqual([1]);
    expect(result.wrong).toEqual([1, 2]);
  });

  test("빠뜨린 단어는 정답에서만, 덧붙인 단어는 내 답에서만 표시한다", () => {
    const result = grade("It blocks a signal that makes you feel tired.", "it blocks signal that makes you really feel tired");
    expect(result.missed).toEqual([2]);
    expect(result.wrong).toEqual([6]);
  });

  test("아무 단어도 맞지 않아도 같은 형식으로 알려 준다", () => {
    expect(grade("I know.", "hello there")).toEqual({
      correct: false,
      missed: [0, 1],
      wrong: [0, 1],
      shown: ["hello", "there"],
    });
  });
});

describe("hintFor", () => {
  test("단어마다 첫 글자와 글자 수를 보여 주고 문장 부호는 그대로 둔다", () => {
    expect(hintFor("It blocks a signal that makes you feel tired.")).toBe(
      "I_ b_____ a s_____ t___ m____ y__ f___ t____.",
    );
  });

  test("하이픈으로 이은 말은 부분마다 첫 글자를 보여 준다", () => {
    expect(hintFor("The two-minute rule")).toBe("T__ t__-m_____ r___");
  });

  test("숫자, 문장 부호, 아포스트로피는 그대로 보여 준다", () => {
    expect(hintFor('He said, "I doesn\'t earn 10% of $45."')).toBe('H_ s___, "I d____\'_ e___ 10% o_ $45."');
  });
});

describe("다음 단어", () => {
  test("맞게 쓴 데까지 두고 정답의 다음 단어 하나를 붙인다", () => {
    expect(nextWordInput("I bought a lemon.", "i bought")).toBe("I bought a ");
    expect(nextWordInput("I bought a lemon.", "")).toBe("I ");
  });
  test("틀린 단어부터는 정답 단어로 바꾼다", () => {
    expect(nextWordInput("I bought a lemon.", "I brought the")).toBe("I bought ");
  });
  test("문장을 다 썼으면 입력을 그대로 둔다", () => {
    expect(nextWordInput("I bought a lemon.", "I bought a lemon")).toBe("I bought a lemon");
  });
});

test("글자 수 표시는 단어마다 글자를 *로 바꾸고 문장 부호는 뺀다", () => {
  expect(lengthMask("A few years ago,")).toBe("* *** ***** ***");
  expect(lengthMask("I'm a two-minute guy.")).toBe("*'* * ***-****** ***");
});

test("소수점 위치는 채점에 반영하고 끝의 마침표와 퍼센트 표기는 허용한다", () => {
  expect(grade("It is 3.14.", "It is 31.4").correct).toBe(false);
  expect(grade("It is 3.14.", "It is 3.14").correct).toBe(true);
  expect(grade("Only 3.14%.", "only 3.14 percent").correct).toBe(true);
});

test("정답 뒤에 불필요한 단어가 있으면 다음 단어 버튼이 초과분을 지운다", () => {
  expect(nextWordInput("I bought a lemon.", "I bought a lemon today")).toBe("I bought a lemon. ");
});

test("숫자 일부만 맞아도 원래 단어 위치에 오답을 표시한다", () => {
  expect(grade("We saw 21 birds", "we saw twenty two birds")).toEqual({
    correct: false, missed: [2], wrong: [3], shown: ["we", "saw", "twenty", "two", "birds"],
  });
  expect(grade("twenty", "21").wrong).toEqual([0]);
  expect(grade("21", "twenty").missed).toEqual([0]);
});

test("입력한 문자만 색상별로 나누고 단어 경계와 원문을 유지한다", () => {
  expect(liveInput("The human voice.", "tha")).toEqual([
    { text:"th", state:"correct" }, { text:"a", state:"wrong" },
  ]);
  for (const typed of ["I'M a two-minute guy.", "im  a\ntwo minute guy"]) {
    const runs = liveInput("I'm a two-minute guy.",typed);
    expect(runs.map(r=>r.text).join("")).toBe(typed);
    expect(runs.some(r=>r.state==="wrong")).toBe(false);
  }
  expect(liveInput("The human", "thex human").filter(r=>r.state==="wrong")).toEqual([{text:"x",state:"wrong"}]);
});

test("오타 차단은 삭제·중간 수정·선택 교체와 붙여넣기를 처리한다", () => {
  const answer = "The human voice.";
  expect(acceptedEdit(answer, "th", "tha", 3).value).toBe("th");
  expect(acceptedEdit(answer, "th", "th ", 3).value).toBe("th");
  expect(acceptedEdit(answer, "", "The huxan", 9).value).toBe("The hu");
  expect(acceptedEdit(answer, "the human", "th human", 2).value).toBe("th human");
  expect(acceptedEdit(answer, "th human", "the human", 3).value).toBe("the human");
  expect(acceptedEdit(answer, "the human", "tha human", 3)).toEqual({value:"the human",caret:2});
});
