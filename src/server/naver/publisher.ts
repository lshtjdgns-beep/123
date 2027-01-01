import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { Frame, Page } from "playwright";
import { launchHeadedNaverContext, saveStorageState } from "../browser/playwrightManager";
import { smartEditor as sel } from "./naverSelectors";
import { wrapIntoRunLines, type Mark } from "@/lib/centeredLineWrap";
import { splitIntoSections, removeFirstMatchingParagraph } from "@/lib/sectionAssignment";
import { randomExtraGap } from "@/lib/imagePlan";
import { isLabelParagraph, type ContentBlock } from "@/lib/textToHtml";
import { DATA_DIR, sessionStatePath } from "@/lib/paths";

export type PublishMode = "draft" | "live";
export type Visibility = keyof typeof sel.visibilityRadioLabel;

export type PublishInput = {
  blogId: string;
  title: string;
  blocks: ContentBlock[];
  leadImagePath: string | null;
  /** 소제목 i 바로 아래 메인 사진 */
  sectionImagePaths: (string | null)[];
  /** 소제목 i 섹션 안에 2~3문장마다 흩뿌릴 추가 이미지 */
  sectionExtraPaths: string[][];
  /** 소제목 i 사진 아래 캡션으로 쓸 강조 문장(원래 위치에서는 제거) */
  sectionCaptions: (string | null)[];
  tags: string[];
  places: string[];
  /** 정보 박스의 주소 — 대표 장소를 상호명으로 못 찾으면 이걸로 다시 찾는다 */
  placeAddress?: string | null;
  mode: PublishMode;
  visibility?: Visibility;
  onProgress?: (msg: string) => void;
};

/** warnings: 발행은 됐지만 사람이 확인해야 할 것(예: 하이라이트를 끄지 못해 이후 하이라이트를 생략함) */
export type PublishResult = { success: boolean; url: string | null; error: string | null; warnings?: string[] };

/**
 * 에디터 상태.
 *  - 타이핑모드 토글(굵게/밑줄/하이라이트): "이제부터 입력하는 글자"에 적용 → 켜고·타이핑·끄기로만 다룬다.
 *  - 현재상태 적용 버튼(정렬, 표 셀 배경색): 커서/셀에 직접 적용 → 끝나고 "리셋"을 부르지 않는다.
 *    정렬은 문서 전체에서 딱 한 번(첫 문단에 텍스트가 생긴 직후) 설정하면 이후 문단에 상속된다.
 */
type EditorState = {
  fresh: boolean;
  alignmentSet: boolean;
  marks: Record<Mark, boolean>;
  /** 하이라이트 끄기 방법: 팔레트의 "색 없음" 버튼 → 흰색 스와치 → 포기(이후 하이라이트 생략) */
  highlightOff: "noColor" | "white" | "disabled";
  /** 하이라이트를 끈 직후 — 다음 평문이 정말 노란색이 아닌지 DOM으로 확인해야 함 */
  verifyHighlightOff: boolean;
  paletteLogged: boolean;
  warnings: string[];
  /** 대표 장소 지도: 첫 정보 박스(주소) 바로 앞에 한 번 넣는다 */
  topPlace: string | null;
  placeAddress: string | null;
  topPlaceDone: boolean;
  headingStyleFallbackLogged: boolean;
};

const wait = (page: Page, ms: number) => page.waitForTimeout(ms);

async function isVisible(frame: Frame, selector: string, timeout = 1500): Promise<boolean> {
  try {
    await frame.locator(selector).first().waitFor({ state: "visible", timeout });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- 진입/팝업

async function getEditorFrame(page: Page): Promise<Frame> {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    const frame = page.frame({ name: sel.mainFrameName });
    if (frame && (await frame.locator(sel.titleArea).count().catch(() => 0)) > 0) return frame;
    await wait(page, 500);
  }
  throw new Error("네이버 에디터(mainFrame)를 찾지 못했습니다. 네이버 화면을 확인해주세요.");
}

/**
 * 로그인된 세션이 실제로는 다른 계정인데 활성 blogId로 글쓰기 페이지에 들어가면, 네이버가
 * 에러 없이 그 다른 계정의 홈으로 조용히 리다이렉트한다. 여기서 잡지 않으면 "에디터
 * iframe을 못 찾음" 같은 엉뚱한 타임아웃으로 원인을 알 수 없게 된다.
 */
function assertBlogIdMatches(page: Page, blogId: string) {
  const url = page.url();
  if (/nid\.naver\.com/.test(url)) throw new Error("네이버 로그인이 만료되었습니다. 설정 페이지에서 다시 로그인해주세요.");
  if (url.includes("PostWriteForm.naver")) return;
  const m = /blog\.naver\.com\/([\w-]+)/.exec(url);
  if (m && m[1] !== blogId && !/\.naver$/.test(m[1])) {
    throw new Error(`로그인된 네이버 세션은 "${m[1]}" 계정인데, 활성 블로그는 "${blogId}"입니다. 설정에서 계정을 전환하거나 해당 계정으로 다시 로그인해주세요.`);
  }
}

/**
 * "작성 중인 글이 있습니다. 이어서 작성하시겠습니까?" 팝업.
 * ⚠ 3초만 기다리면 늦게 뜬 팝업을 놓치고 제목 타이핑을 시작하는데, 타이핑 중 Enter가 팝업의
 * 기본 버튼(이어서 작성)을 눌러 이전 글이 불러와지고 그 위에 같은 글이 또 써졌다(사용자 PC 실측).
 * 그래서 8초 동안 계속 살펴보고, 뜨면 "취소"(새 글 쓰기)를 누른다.
 */
export async function dismissContinueWritingPopup(frame: Frame) {
  const page = frame.page();
  const cancel = frame.locator(sel.continueWritingPopup.cancelButton).first();
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    if (await cancel.isVisible().catch(() => false)) {
      await cancel.click().catch(() => {});
      debugLog("이어서 작성 팝업 → 취소(새 글)");
      await wait(page, 600);
      return;
    }
    await wait(page, 300);
  }
}

/**
 * 제목·본문에 글자나 사진·인용구 같은 컴포넌트가 이미 있으면 "비어 있지 않음".
 * ⚠ 빈 에디터에도 회색 안내 문구("제목", "본문에 #을 이용하여 태그를 사용해보세요!")가
 * .se-placeholder 요소로 들어 있다 — 이걸 글자로 세면 빈 화면을 "이전 글이 열려 있음"으로
 * 오판해서 매번 멈췄다(사용자 PC 실측). 안내 문구 요소는 빼고 센다.
 */
export async function isEditorEmpty(frame: Frame): Promise<{ empty: boolean; summary: string }> {
  const info = await frame
    .evaluate((s) => {
      const PH = ".se-placeholder, [class*='placeholder']";
      const titleEl = document.querySelector(s.titleArea);
      const titleClone = titleEl ? (titleEl.cloneNode(true) as Element) : null;
      titleClone?.querySelectorAll(PH).forEach((x) => x.remove());
      const wrap = document.querySelector(s.bodyArea);
      const bodyClone = wrap ? (wrap.cloneNode(true) as Element) : null;
      bodyClone?.querySelectorAll(PH).forEach((x) => x.remove());
      const bodyText = bodyClone
        ? Array.from(bodyClone.querySelectorAll(".se-component.se-text"), (c) => c.textContent ?? "").join("")
        : "";
      const nonText = wrap
        ? Array.from(wrap.querySelectorAll(".se-component:not(.se-text):not(.se-documentTitle)"), (c) => c.className.split(/\s+/).filter((k) => k !== "se-component" && k.startsWith("se-"))[0] ?? "?")
        : [];
      return {
        title: (titleClone?.textContent ?? "").replace(/\u200b/g, "").trim(),
        bodyText: bodyText.replace(/\u200b/g, "").trim(),
        nonText,
      };
    }, { titleArea: sel.titleArea, bodyArea: sel.bodyArea })
    .catch(() => null);
  if (!info) return { empty: true, summary: "" }; // 판별 실패 시 막지는 않는다
  const empty = !info.title && !info.bodyText && info.nonText.length === 0;
  const summary = [
    info.title && `제목 "${info.title.slice(0, 20)}"`,
    info.bodyText && `본문 "${info.bodyText.slice(0, 20)}…"(${info.bodyText.length}자)`,
    info.nonText.length && `사진·지도 등 ${info.nonText.length}개(${[...new Set(info.nonText)].join(", ")})`,
  ].filter(Boolean).join(", ");
  if (!empty) debugLog(`에디터가 비어 있지 않음: ${summary}`);
  return { empty, summary };
}

/** 빈 글쓰기 화면을 연다. 이전 글이 열려 있으면 한 번 새로 고치고, 그래도 안 비면 멈춘다(덮어쓰기 방지). */
async function openFreshEditor(page: Page, blogId: string): Promise<Frame> {
  let lastSummary = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.goto(sel.writeUrlTemplate(blogId), { waitUntil: "domcontentloaded", timeout: 45000 });
    await wait(page, 3000);
    assertBlogIdMatches(page, blogId);
    const frame = await getEditorFrame(page);
    await dismissContinueWritingPopup(frame);
    await dismissHelpPanel(frame);
    const check = await isEditorEmpty(frame);
    if (check.empty) return frame;
    lastSummary = check.summary;
  }
  throw new Error(
    `네이버 글쓰기 화면에 이미 내용이 있어서 멈췄습니다(같은 글이 겹쳐 써지는 것을 막기 위해). 발견한 내용: ${lastSummary}. ` +
      "네이버 블로그 글쓰기 화면에서 그 글을 저장하거나 지운 뒤 다시 시도해주세요.",
  );
}

async function dismissHelpPanel(frame: Frame) {
  if (await isVisible(frame, sel.helpPanelCloseButton, 1500)) {
    await frame.locator(sel.helpPanelCloseButton).first().click();
    await wait(frame.page(), 300);
  }
}

// ---------------------------------------------------------------- 서식 토글

// ⚠ 굵게/밑줄은 반드시 툴바 버튼 클릭으로. Ctrl+B/Ctrl+U는 Enter 직후(새 문단이 안정화되기
// 전)에 누르면 키 입력이 씹혀 토글이 한 박자 밀리고, 글 나머지 전체에 밑줄이 번지는 버그가
// 된다. waitForTimeout을 늘려도 안 고쳐졌고, 툴바 버튼으로 바꾸니 완전히 해결됐다.
async function toggleBold(frame: Frame) {
  await frame.locator(sel.bold.toolbarButton).first().click();
  await wait(frame.page(), 80);
}

async function toggleUnderline(frame: Frame) {
  await frame.locator(sel.underline.toolbarButton).first().click();
  await wait(frame.page(), 80);
}

// ⚠ 하이라이트를 "평문으로 타이핑 후 Selection API로 재선택해 색 입히기"로 구현하면 색이
// 켜진 채로 뒤 문단이 전부 하이라이트되는 버그가 난다. 반드시 켜기 → 입력 → 끄기.
//
// ⚠ 끄기: "같은 노란 스와치를 다시 누르면 해제"는 틀린 가정이었다 — 실제로는 계속 노란색이라
// 첫 하이라이트 이후 모든 문단이 노랗게 칠해졌다(사용자 PC 실측). 그래서
//  1) 팔레트 안에서 "색 없음" 버튼을 런타임에 찾아 누르고(data-color/클래스/라벨로 판별),
//  2) 다음 평문을 친 뒤 DOM에서 정말 노란색이 아닌지 확인하고,
//  3) 아니면 흰색 스와치로, 그것도 안 되면 이후 하이라이트를 생략한다(전부 노랗게 되는 것보다 낫다).
// 팔레트 버튼 목록은 data/editor-debug.log에 남긴다 — 정확한 셀렉터를 확정하는 데 쓴다.

const PALETTE_MARK = "data-nb-palette-target";
/** 흰색·투명이 아닌 배경색이면 "아직 칠해지는 중"으로 본다(네이버가 노란색을 조금 다른 값으로 렌더해도 잡히게) */
function isColored(bg: string | null): boolean {
  return Boolean(bg) && !["rgba(0, 0, 0, 0)", "transparent", "rgb(255, 255, 255)", "rgba(255, 255, 255, 1)"].includes(bg!);
}

async function openHighlightPalette(frame: Frame) {
  await frame.locator(sel.highlight.toolbarButton).first().click({ timeout: 5000 });
  await wait(frame.page(), 150);
}

/** 노란 스와치가 들어 있는 팔레트 안의 버튼들 설명(디버그) + 원하는 버튼에 표식 달기 */
export async function markPaletteButton(frame: Frame, want: "noColor" | "white", yellowSelector: string) {
  return frame.evaluate(
    ({ yellowSelector, want, mark }) => {
      document.querySelectorAll(`[${mark}]`).forEach((el) => el.removeAttribute(mark));
      const yellow = document.querySelector(yellowSelector);
      let box: Element | null = yellow;
      for (let i = 0; i < 5 && box && box.querySelectorAll("button").length < 8; i++) box = box.parentElement;
      const buttons = Array.from((box ?? document).querySelectorAll("button"));
      const described = buttons.map((b) =>
        [b.className, b.getAttribute("data-color"), b.getAttribute("title"), b.getAttribute("aria-label"), (b.textContent ?? "").trim()].join(" | "),
      );
      const target = buttons.find((b) => {
        const color = (b.getAttribute("data-color") ?? "").toLowerCase();
        const label = `${b.className} ${b.getAttribute("title") ?? ""} ${b.getAttribute("aria-label") ?? ""} ${b.textContent ?? ""}`;
        if (want === "white") return /^#?(fff|ffffff)$/.test(color);
        return (
          (b.hasAttribute("data-color") && ["", "transparent", "none", "#00000000"].includes(color)) ||
          /no-?color|transparent|color-none|none-color/i.test(b.className) ||
          /없음|투명|제거|초기화|지우기|색\s*없/.test(label)
        );
      });
      if (target) target.setAttribute(mark, "1");
      return { found: Boolean(target), described, target: target ? described[buttons.indexOf(target)] : null };
    },
    { yellowSelector, want, mark: PALETTE_MARK },
  );
}

function debugLog(message: string) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(path.join(DATA_DIR, "editor-debug.log"), `[${new Date().toISOString()}] ${message}\n`);
  } catch { /* 디버그 로그 실패는 무시 */ }
}

function logPalette(lines: string[]) {
  debugLog(`하이라이트 팔레트 버튼 (class | data-color | title | aria-label | text):\n${lines.map((l) => `  ${l}`).join("\n")}`);
}

async function highlightOn(frame: Frame) {
  await openHighlightPalette(frame);
  await frame.locator(sel.highlight.swatch(sel.highlight.yellow)).first().click({ timeout: 5000 });
  await wait(frame.page(), 120);
}

async function highlightOff(frame: Frame, state: EditorState) {
  await openHighlightPalette(frame);
  // 1순위: 실측으로 확인된 "색상 없음" 버튼
  if (state.highlightOff === "noColor") {
    const confirmed = frame.locator(sel.highlight.noColorButton).first();
    if (await confirmed.isVisible({ timeout: 1000 }).catch(() => false)) {
      await confirmed.click();
      await wait(frame.page(), 120);
      state.verifyHighlightOff = true;
      return;
    }
  }
  // 네이버가 팔레트를 바꿨을 때를 위한 대비: 버튼 목록을 기록하고 후보를 찾아 누른다
  const yellow = sel.highlight.swatch(sel.highlight.yellow);
  if (!state.paletteLogged) {
    state.paletteLogged = true;
    const dump = await markPaletteButton(frame, "noColor", yellow).catch(() => null);
    if (dump) logPalette(dump.described);
  }
  let mode = state.highlightOff;
  let info = mode === "noColor" ? await markPaletteButton(frame, "noColor", yellow).catch(() => null) : null;
  if (mode === "noColor" && !info?.found) mode = state.highlightOff = "white";
  if (mode === "white") info = await markPaletteButton(frame, "white", yellow).catch(() => null);
  debugLog(`하이라이트 끄기 시도: 방법=${mode}, 누른 버튼=${info?.target ?? "(못 찾음)"}`);
  if (info?.found) {
    await frame.locator(`[${PALETTE_MARK}]`).first().click();
  } else {
    // 끌 방법이 없다 — 팔레트만 닫고 이후 하이라이트는 생략
    state.highlightOff = "disabled";
    await frame.page().keyboard.press("Escape");
  }
  await wait(frame.page(), 120);
  state.verifyHighlightOff = true;
}

/** 방금 친 평문(본문 마지막 문단의 마지막 글자 조각)의 배경색 */
export async function lastTypedBackground(frame: Frame): Promise<string | null> {
  return frame
    .evaluate((paragraphSelector) => {
      const paras = document.querySelectorAll(paragraphSelector);
      const p = paras[paras.length - 1];
      if (!p) return null;
      const leaves = Array.from(p.querySelectorAll("span")).filter((x) => (x.textContent ?? "").trim() && !x.querySelector("span"));
      let el: Element | null = leaves[leaves.length - 1] ?? null;
      while (el && el !== p.parentElement) {
        const bg = getComputedStyle(el).backgroundColor;
        if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") return bg;
        el = el.parentElement;
      }
      return "";
    }, sel.bodyParagraph)
    .catch(() => null);
}

/** 하이라이트를 끈 뒤 친 평문이 아직 노란색이면 다음 방법으로 단계를 내린다 */
async function verifyHighlightOff(frame: Frame, state: EditorState) {
  if (!state.verifyHighlightOff) return;
  state.verifyHighlightOff = false;
  const bg = await lastTypedBackground(frame);
  if (!isColored(bg)) return;
  debugLog(`하이라이트를 껐는데 다음 글자 배경색이 ${bg} — 다른 방법으로 다시 끕니다`);
  if (state.highlightOff === "noColor") {
    state.highlightOff = "white";
    await highlightOff(frame, state); // 흰색으로 다시 끄기(이후 글자부터 적용)
  } else {
    state.highlightOff = "disabled";
    debugLog("하이라이트를 끌 방법을 찾지 못함 — 이후 하이라이트 생략");
    state.warnings.push("에디터에서 노란 하이라이트를 끄지 못했습니다. 일부 문장이 노랗게 칠해졌을 수 있으니 임시저장 글을 확인해주세요. (data/editor-debug.log 참고)");
  }
}

async function applyMarks(frame: Frame, state: EditorState, desired: Set<Mark>) {
  if (state.marks.bold !== desired.has("bold")) { await toggleBold(frame); state.marks.bold = !state.marks.bold; }
  if (state.marks.underline !== desired.has("underline")) { await toggleUnderline(frame); state.marks.underline = !state.marks.underline; }
  const wantHl = desired.has("highlight") && state.highlightOff !== "disabled";
  if (state.marks.highlight !== wantHl) {
    try {
      if (wantHl) await highlightOn(frame);
      else await highlightOff(frame, state);
      state.marks.highlight = wantHl;
    } catch (e) {
      // 툴바에서 형광펜 버튼을 못 찾음(커서가 사진·인용구 안에 있는 등) — 글 전체를 실패시키지 않고 그 강조만 건너뜀
      await frame.page().keyboard.press("Escape").catch(() => {});
      debugLog(`하이라이트 ${wantHl ? "켜기" : "끄기"} 실패: ${(e as Error).message.split("\n")[0]}`);
      if (!wantHl) state.warnings.push("노란 하이라이트를 끄는 중 문제가 있었습니다. 임시저장 글의 노란색 부분을 확인해주세요.");
      if (wantHl) state.marks.highlight = false;
    }
  }
}

const NO_MARKS = new Set<Mark>();

/** 정렬 드롭다운은 빈 문서 상태에선 렌더되지 않아 타임아웃 난다 — 첫 텍스트 직후 1회만 */
async function setAlignmentCenterOnce(frame: Frame, state: EditorState) {
  if (state.alignmentSet) return;
  try {
    await frame.locator(sel.align.dropdownToggle).first().click({ timeout: 5000 });
    await wait(frame.page(), 150);
    await frame.locator(sel.align.centerButton).first().click({ timeout: 5000 });
    await wait(frame.page(), 150);
  } catch (e) {
    console.warn("[publish] 가운데 정렬 설정 실패(계속 진행):", (e as Error).message);
  }
  state.alignmentSet = true;
}

// ---------------------------------------------------------------- 텍스트

async function typeRuns(frame: Frame, state: EditorState, runs: { text: string; marks: Mark[] }[], opts: { verify?: boolean } = {}) {
  const page = frame.page();
  for (const run of runs) {
    await applyMarks(frame, state, new Set(run.marks));
    await page.keyboard.type(run.text, { delay: 8 });
    if (!state.marks.highlight && opts.verify) await verifyHighlightOff(frame, state);
    // 정렬은 일반 본문 문단에서만 1회 설정 — 맨 위 정보 박스(인용구)·표 안에서 설정하면 본문에 상속되지 않는다
    if (state.fresh && opts.verify) {
      state.fresh = false;
      await setAlignmentCenterOnce(frame, state);
    }
  }
  await applyMarks(frame, state, NO_MARKS);
}

/**
 * 문단 하나 = 8~15자 줄 여러 개(가운데 정렬) + 빈 줄.
 * 정보 라벨("**주차**" 같은 굵은 짧은 줄)은 바로 아래 설명과 붙도록 빈 줄을 넣지 않는다.
 * verify: 본문 일반 문단에서만 하이라이트 해제를 DOM으로 확인한다(표·인용구 안은 위치가 달라 제외).
 */
async function typeParagraph(frame: Frame, state: EditorState, text: string) {
  const page = frame.page();
  for (const line of wrapIntoRunLines(text)) {
    await typeRuns(frame, state, line, { verify: true });
    await page.keyboard.press("Enter");
    await wait(page, 60);
  }
  if (!isLabelParagraph(text)) {
    await page.keyboard.press("Enter");
    await wait(page, 60);
  }
}

/**
 * 목차: 인용구 박스를 남발하면 신뢰가 떨어진다(사용자 피드백) — 굵은 "목차" 라벨 + 번호 목록을 일반 글로.
 * 항목 사이에는 빈 줄을 넣지 않고, 목록이 끝나면 빈 줄 하나.
 */
async function typeTocPlain(frame: Frame, state: EditorState, items: string[]) {
  const page = frame.page();
  await typeParagraph(frame, state, "**목차**");
  for (const item of items) {
    for (const line of wrapIntoRunLines(item)) {
      await typeRuns(frame, state, line, { verify: true });
      await page.keyboard.press("Enter");
      await wait(page, 60);
    }
  }
  await page.keyboard.press("Enter");
  await wait(page, 60);
}

// ---------------------------------------------------------------- 컴포넌트

/**
 * 인용구/표 안에 커서가 있으면 Enter는 "다음 줄 추가"라 컴포넌트를 못 빠져나온다.
 * 마지막 컴포넌트의 bounding box 바로 아래 빈 공간을 클릭해서 새 일반 문단으로 나온다.
 */
async function clickBelowLastComponent(frame: Frame, componentSelector = ".se-component") {
  const page = frame.page();
  const comp = frame.locator(componentSelector).last();
  const box = await comp.boundingBox();
  if (!box) throw new Error("컴포넌트 위치를 찾지 못했습니다.");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height + 18);
  await wait(page, 250);
}

async function insertQuotation(frame: Frame, style: "line" | "underline" | "corner", state?: EditorState) {
  // 드롭다운 토글은 2개 매칭 — 두 번째가 스타일 목록을 연다
  await frame.locator(sel.quotation.dropdownToggle).nth(1).click();
  await wait(frame.page(), 250);
  if (style === "line") {
    // 소제목: 글쓴이가 가장 많이 쓰는 라인 인용구(quotation_line, 21개 글에서 65회).
    // 버튼 이름은 다른 스타일 버튼과 같은 규칙으로 추정 — 없으면 밑줄 인용구로 대신한다.
    const line = frame.locator(sel.quotation.lineStyleButton).first();
    if (await line.isVisible({ timeout: 1500 }).catch(() => false)) {
      await line.click();
      await wait(frame.page(), 400);
      return;
    }
    if (state && !state.headingStyleFallbackLogged) {
      state.headingStyleFallbackLogged = true;
      debugLog("라인 인용구 버튼을 찾지 못해 소제목을 밑줄 인용구로 넣습니다.");
    }
    style = "underline";
  }
  await frame.locator(style === "underline" ? sel.quotation.underlineStyleButton : sel.quotation.cornerStyleButton).first().click();
  await wait(frame.page(), 400);
}

async function typeHeading(frame: Frame, state: EditorState, text: string) {
  await applyMarks(frame, state, NO_MARKS);
  await insertQuotation(frame, "line", state);
  await frame.page().keyboard.type(text, { delay: 8 });
  await clickBelowLastComponent(frame, sel.quotation.component);
}

/** 정보 박스(주소·영업시간): 모서리 인용구, 줄마다 한 줄. 글 전체에 최대 1개(limitInfoBox) */
async function typeBoxLines(frame: Frame, state: EditorState, lines: string[]) {
  const page = frame.page();
  await applyMarks(frame, state, NO_MARKS);
  await insertQuotation(frame, "corner");
  const wrapped = lines.flatMap((l) => wrapIntoRunLines(l));
  for (let i = 0; i < wrapped.length; i++) {
    await typeRuns(frame, state, wrapped[i]);
    if (i < wrapped.length - 1) await page.keyboard.press("Enter");
  }
  await clickBelowLastComponent(frame, sel.quotation.component);
}

async function setCellBackground(frame: Frame, hex: string) {
  await frame.locator(sel.table.cellBackgroundColorButton).first().click();
  await wait(frame.page(), 150);
  await frame.locator(sel.highlight.swatch(hex)).first().click();
  await wait(frame.page(), 120);
}

/** 표: 3x3 고정, Tab 이동 안 됨 → 셀마다 개별 클릭. ⚠ 다 칠한 뒤 배경색 "리셋"을 부르지 말 것
 *  (커서가 마지막 셀에 있어서 리셋이 마지막 셀 색을 지운다 — 9칸 중 마지막 칸만 색이 빠지던 버그) */
async function typeTable(frame: Frame, state: EditorState, rows: string[][]) {
  const page = frame.page();
  await applyMarks(frame, state, NO_MARKS);
  await frame.locator(sel.table.insertButton).first().click();
  await wait(page, 600);
  const table = frame.locator(sel.table.component).last();
  const cells = table.locator(sel.table.cell);
  const count = Math.min(await cells.count(), 9);
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / 3);
    const c = i % 3;
    await cells.nth(i).click();
    await wait(page, 100);
    await setCellBackground(frame, r === 0 ? sel.highlight.yellow : sel.table.bodyRowGrey).catch((e) =>
      console.warn("[publish] 셀 배경색 실패:", (e as Error).message),
    );
    const text = rows[r]?.[c] ?? "";
    if (text) await typeRuns(frame, state, [{ text: text.replace(/\*\*|__|==/g, ""), marks: r === 0 ? ["bold"] : [] }]);
  }
  await clickBelowLastComponent(frame, sel.table.component);
}

async function ensureTextCaret(frame: Frame) {
  if (await isVisible(frame, sel.bold.toolbarButton, 2000)) return;
  await clickBelowLastComponent(frame).catch(() => {});
  if (await isVisible(frame, sel.bold.toolbarButton, 2000)) return;
  throw new Error("이미지 삽입 후 본문 텍스트 커서를 복구하지 못했습니다.");
}

async function insertSingleImage(frame: Frame, imagePath: string) {
  const page = frame.page();
  const chooser = page.waitForEvent("filechooser", { timeout: 15000 });
  await frame.locator(sel.imageToolbarButton).first().click();
  await (await chooser).setFiles(imagePath);
  await page.waitForTimeout(1500);
  await page.keyboard.press("Enter");

  const closeBtn = frame.locator(sel.librarySidebarCloseButton).first();
  if (await closeBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
    await closeBtn.click();
    await page.waitForTimeout(200);
    // ⚠ 이 클릭이 실제 DOM 포커스를 버튼으로 뺏어간다. 정렬 같은 툴바 명령은 에디터 내부의
    // 논리적 커서로 동작해서 괜찮지만, page.keyboard.type()은 실제 DOM 포커스가 있는 요소로
    // 키 이벤트를 보내므로 다음 텍스트가 버튼으로 들어가 통째로 사라진다(리드 이미지 뒤
    // 첫 줄이 계속 안 보이던 버그). 포커스를 본문으로 되돌린다.
    // ⚠ force 필수: 방금 만들어진 빈 문단 위에 에디터 자신의 캐럿(se-caret, .se-selection
    // 레이어)이 얹혀 있어서 force 없이는 Playwright "가려짐 없음" 검사가 30초 내내 실패한다.
    await frame.locator(sel.bodyParagraph).last().click({ force: true, timeout: 5000 });
    await page.waitForTimeout(100);
  }
  await ensureTextCaret(frame);
}

// ---------------------------------------------------------------- 장소

async function closePlacePopup(frame: Frame) {
  const page = frame.page();
  if (!(await isVisible(frame, sel.place.popup, 500))) return;
  const close = frame.locator(sel.place.closeButton).first();
  if (await close.isVisible().catch(() => false)) await close.click().catch(() => {});
  else await page.keyboard.press("Escape");
  await wait(page, 300);
  if (await isVisible(frame, sel.place.popup, 300)) await page.keyboard.press("Escape");
}

/** 글이 길수록(이미지 30장+) 에디터가 느려진다 — 1.2초 고정 대기로는 "결과 없음" 오판 */
async function searchPlaceOnce(frame: Frame, query: string): Promise<boolean> {
  const page = frame.page();
  const input = frame.locator(sel.place.searchInput).first();
  await input.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Delete");
  await input.type(query, { delay: 20 });
  for (let attempt = 0; attempt < 2; attempt++) {
    await frame.locator(sel.place.searchButton).first().click().catch(() => page.keyboard.press("Enter"));
    for (let i = 0; i < 12; i++) {
      await wait(page, 500);
      if ((await frame.locator(sel.place.resultItem).count()) > 0) return true;
    }
  }
  return false;
}

async function insertPlace(frame: Frame, place: string, address?: string | null): Promise<boolean> {
  const page = frame.page();
  await frame.locator(sel.place.insertButton).first().click();
  await frame.locator(sel.place.popup).first().waitFor({ state: "visible", timeout: 10000 });
  // 네이버 지도 정식명은 "OO점" 없이 등록된 경우가 많다
  const queries = [
    place,
    ...(/점$/.test(place) ? [place.replace(/\s*\S*점$/, "").trim() || place.slice(0, -1)] : []),
    // 상호명으로 못 찾으면 주소로(주소를 넣으면 장소가 들어가게 — 사용자 요청)
    ...(address ? [address] : []),
  ];
  for (const q of queries) {
    if (!q || !(await searchPlaceOnce(frame, q))) continue;
    const item = frame.locator(sel.place.resultItem).first();
    await item.hover();
    await wait(page, 200);
    await item.locator(sel.place.addButtonInResult).first().click({ force: true }); // hover해야 보임
    await wait(page, 300);
    await frame.locator(sel.place.confirmButton).last().click();
    await wait(page, 800);
    return true;
  }
  // ⚠ 못 찾았으면 반드시 닫는다 — 팝업이 남으면 마지막 "저장" 버튼을 가려 30초 타임아웃
  await closePlacePopup(frame);
  return false;
}

async function insertPlaces(frame: Frame, places: string[], onProgress?: (m: string) => void, address?: string | null): Promise<boolean[]> {
  const results: boolean[] = [];
  for (const p of places) {
    onProgress?.(`장소 "${p}" 첨부 중…`);
    try {
      const ok = await insertPlace(frame, p, address);
      if (!ok) debugLog(`장소 검색 결과 없음: ${p}`);
      results.push(ok);
    } catch (e) {
      debugLog(`장소 첨부 실패: ${p} — ${(e as Error).message.split("\n")[0]}`);
      await closePlacePopup(frame);
      results.push(false);
    }
  }
  return results;
}

// ---------------------------------------------------------------- 저장/발행

async function submitSaveDraft(frame: Frame) {
  const page = frame.page();
  await closePlacePopup(frame);
  const btn = frame.locator(sel.saveDraftButton).first();
  try {
    await btn.click({ timeout: 8000 });
  } catch {
    await btn.click({ force: true, timeout: 8000 });
  }
  await wait(page, 2500);
}

async function submitPublish(frame: Frame, tags: string[], visibility: Visibility, blogId: string): Promise<string | null> {
  const page = frame.page();
  await closePlacePopup(frame);
  await frame.locator(sel.publishOpenButton).first().click({ timeout: 8000 });
  await wait(page, 800);
  const tagInput = frame.locator(sel.tagInput).first();
  if (await tagInput.isVisible({ timeout: 3000 }).catch(() => false)) {
    for (const t of tags.slice(0, 30)) {
      await tagInput.click();
      await tagInput.type(t, { delay: 15 });
      await page.keyboard.press("Enter");
      await wait(page, 120);
    }
  }
  await frame.locator(sel.visibilityRadioLabel[visibility]).first().click({ timeout: 3000 }).catch(() => {});
  await frame.locator(sel.publishConfirmButton).first().click({ timeout: 8000 });
  const re = new RegExp(`blog\\.naver\\.com/${blogId}/(\\d+)|logNo=(\\d+)`);
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const urls = [page.url(), ...page.frames().map((f) => f.url())];
    const hit = urls.find((u) => re.test(u));
    if (hit) return hit;
    await wait(page, 500);
  }
  return page.url();
}

// ---------------------------------------------------------------- 본문 조립

/**
 * 대표 장소 지도. 글쓴이 글에서는 "매장 정보" 소제목 → 지도 → 주소·영업시간 인용구 순서라
 * 첫 정보 박스 바로 앞에 넣는다(정보 박스가 없는 글이면 리드 사진 바로 아래에).
 */
async function insertTopPlace(frame: Frame, state: EditorState, onProgress?: (m: string) => void) {
  if (state.topPlaceDone || !state.topPlace) return;
  state.topPlaceDone = true;
  await applyMarks(frame, state, NO_MARKS);
  const [ok] = await insertPlaces(frame, [state.topPlace], onProgress, state.placeAddress);
  if (ok) {
    // 지도 컴포넌트 아래로 나와서 이어 쓴다(이미지와 같은 방식으로 텍스트 커서 확인)
    await clickBelowLastComponent(frame).catch(() => {});
    await ensureTextCaret(frame);
  } else {
    state.warnings.push(`대표 장소 "${state.topPlace}"${state.placeAddress ? `(주소 ${state.placeAddress})` : ""}를 네이버 지도에서 찾지 못해 지도를 넣지 못했습니다.`);
  }
}

async function typeBlock(frame: Frame, state: EditorState, b: ContentBlock) {
  if (b.type === "photoQuote") await insertTopPlace(frame, state);
  switch (b.type) {
    case "paragraph": return typeParagraph(frame, state, b.text);
    case "heading": return typeHeading(frame, state, b.text);
    case "table": return typeTable(frame, state, b.rows);
    case "toc": return typeTocPlain(frame, state, b.items);
    case "photoQuote": return typeBoxLines(frame, state, b.text.split("\n"));
  }
}

async function fillBody(frame: Frame, input: PublishInput, state: EditorState) {
  const { onProgress } = input;
  await frame.locator(sel.bodyParagraph).first().click({ force: true });
  await wait(frame.page(), 200);

  if (input.leadImagePath) {
    onProgress?.("리드 이미지 삽입 중…");
    await insertSingleImage(frame, input.leadImagePath);
  }

  // 대표 장소 지도는 첫 정보 박스 바로 앞(typeBlock)에서 넣는다. 정보 박스가 없는 글이면 여기서(리드 사진 아래).
  if (!input.blocks.some((b) => b.type === "photoQuote")) await insertTopPlace(frame, state, onProgress);

  const sections = splitIntoSections(input.blocks);
  for (const b of sections[0].blocks) await typeBlock(frame, state, b);

  for (let s = 1; s < sections.length; s++) {
    const idx = s - 1;
    onProgress?.(`본문 입력 중 (소제목 ${idx + 1}/${sections.length - 1})…`);
    await typeHeading(frame, state, sections[s].heading ?? "");
    let blocks = sections[s].blocks;
    const isInfoSection = blocks.some((b) => b.type === "photoQuote");
    const main = isInfoSection ? null : input.sectionImagePaths[idx];
    const caption = input.sectionCaptions[idx];
    if (main) {
      await insertSingleImage(frame, main);
      if (caption) {
        // 같은 문장을 본문에 또 쓰면 중복 — 원래 위치에서는 제거
        await typeParagraph(frame, state, caption);
        blocks = removeFirstMatchingParagraph(blocks, caption);
      }
    }
    // 추가 이미지는 몰아넣지 말고 문장 2~3개마다 하나씩
    const extras = [...(input.sectionExtraPaths[idx] ?? [])];
    // 정보 섹션의 사진은 지도·주소 박스 뒤로 미룬다
    if (isInfoSection && input.sectionImagePaths[idx]) extras.push(input.sectionImagePaths[idx]!);
    let gap = randomExtraGap();
    let sinceLast = 0;
    for (const b of blocks) {
      await typeBlock(frame, state, b);
      if (b.type === "paragraph") sinceLast++;
      if (extras.length && sinceLast >= gap) {
        await insertSingleImage(frame, extras.shift()!);
        sinceLast = 0;
        gap = randomExtraGap();
      }
    }
    for (const rest of extras) await insertSingleImage(frame, rest);
  }
}

export async function publishToNaver(input: PublishInput): Promise<PublishResult> {
  const { blogId, onProgress } = input;
  const context = await launchHeadedNaverContext(blogId);
  try {
    const page = await context.newPage();
    debugLog(`===== 발행 시작 (${input.mode}) "${input.title}" =====`);
    onProgress?.("네이버 글쓰기 화면 여는 중…");
    const frame = await openFreshEditor(page, blogId);

    onProgress?.("제목 입력 중…");
    await frame.locator(sel.titleArea).first().click();
    await page.keyboard.type(input.title, { delay: 10 });

    const state: EditorState = {
      fresh: true, alignmentSet: false, marks: { bold: false, underline: false, highlight: false },
      highlightOff: "noColor", verifyHighlightOff: false, paletteLogged: false, warnings: [],
      topPlace: input.places[0] ?? null, placeAddress: input.placeAddress ?? null, topPlaceDone: false,
      headingStyleFallbackLogged: false,
    };
    await fillBody(frame, input, state);

    if (input.places.length > 1) await insertPlaces(frame, input.places.slice(1), onProgress);

    let url: string | null;
    if (input.mode === "draft") {
      onProgress?.("임시저장 중…");
      await submitSaveDraft(frame);
      url = page.url();
    } else {
      onProgress?.("발행 중…");
      url = await submitPublish(frame, input.tags, input.visibility ?? "public", blogId);
    }
    await saveStorageState(context, sessionStatePath(blogId)).catch(() => {});
    return { success: true, url, error: null, warnings: state.warnings };
  } catch (e) {
    return { success: false, url: null, error: (e as Error).message };
  } finally {
    await context.close().catch(() => {});
  }
}
