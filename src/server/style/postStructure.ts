// 내 블로그 글의 "구조"를 읽는다: 컴포넌트 순서(글·사진·인용구·지도·스티커…), 인용구 스타일,
// 문단 줄. 말투 요약만으로는 글쓴이처럼 쓰지 못해서(사용자 피드백), 실제 글의 뼈대와 문장 예시를
// 생성 프롬프트에 그대로 보여주기 위해 쓴다.
//
// "server-only"를 붙이지 않은 이유: 테스트 스크립트(tsx)에서 직접 import하기 위해. 순수 함수만 둔다.

export type PostComponent = {
  /** text, image, imageStrip, quotation, placesMap, sticker, table, horizontalLine … */
  kind: string;
  /** 인용구 스타일 등: default, quotation_line, quotation_corner … */
  layout: string;
  /** 문단 줄(빈 줄은 ""로 유지 — 줄 묶음 크기를 보려고) */
  lines: string[];
};

export type PostStructure = { title: string; components: PostComponent[] };

function decode(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\u200b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** PostView.naver HTML(SmartEditor ONE 글) → 구조. 정규식 기반 — 컴포넌트 시작 div로 잘라서 본다. */
export function parsePostHtml(html: string): PostStructure {
  const titleChunk = /class="se-component se-documentTitle[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/.exec(html)?.[0] ?? "";
  const title = decode(/<span[^>]*class="[^"]*se-fs-[^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(titleChunk)?.[1] ?? "") ||
    decode(/se-title-text[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "");
  const start = html.indexOf("se-main-container");
  const body = start >= 0 ? html.slice(start) : html;
  const parts = body.split(/<div class="se-component /).slice(1);
  const components: PostComponent[] = [];
  for (const part of parts) {
    const cls = /^([^"]*)"/.exec(part)?.[1] ?? "";
    const tokens = cls.split(/\s+/);
    const kind = (tokens.find((t) => t.startsWith("se-") && !t.startsWith("se-l-")) ?? "se-?").slice(3);
    if (kind === "documentTitle") continue;
    const layout = (tokens.find((t) => t.startsWith("se-l-")) ?? "").slice(5);
    const lines = [...part.matchAll(/<p class="se-text-paragraph[^"]*"[^>]*>([\s\S]*?)<\/p>/g)].map((m) => decode(m[1]));
    components.push({ kind, layout, lines });
  }
  return { title, components };
}

const nonEmpty = (xs: string[]) => xs.filter((x) => x.trim());
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

const isHeadingQuote = (c: PostComponent) =>
  c.kind === "quotation" && ["quotation_line", "quotation_underline"].includes(c.layout) && nonEmpty(c.lines).length === 1 && nonEmpty(c.lines)[0].length <= 15;

// "영업", "브레이크타임", "라스트오더"만 있는 영업시간 박스도 정보 박스로 본다(실제 글에서 "영업 / 11:00~20:30" 형태가 있음)
const isInfoQuote = (c: PostComponent) => c.kind === "quotation" && /주소|영업|위치|브레이크|라스트\s*오더/.test(c.lines.join(" "));

export type StructureStats = {
  posts: number;
  /** 표를 쓴 글 비율 */
  tableRate: number;
  /** 장소 지도를 넣은 글 비율, 넣었다면 글 안의 위치(0=맨 앞, 1=맨 끝) 중앙값 */
  mapRate: number;
  mapPosition: number | null;
  /** 주소·영업시간을 인용구로 따로 보여준 글 비율 */
  infoQuoteRate: number;
  /** 소제목으로 쓴 짧은 인용구 예시(많이 쓴 순) */
  headingExamples: string[];
  /** 소제목 인용구 스타일(가장 많이 쓴 것) */
  headingStyle: string | null;
  /** 첫 줄이 "안녕하세요"류 인사인 글 비율과 가장 흔한 인사 */
  greetingRate: number;
  greeting: string | null;
  /** 한 줄 길이(공백 포함) 중앙값, 빈 줄 없이 이어지는 줄 묶음 크기 중앙값 */
  lineLength: number;
  linesPerChunk: number;
  /** 글당 사진·스티커 평균 */
  imagesPerPost: number;
  stickersPerPost: number;
};

export function analyzeStructure(posts: PostStructure[]): StructureStats {
  const n = posts.length || 1;
  const has = (p: PostStructure, k: string) => p.components.some((c) => c.kind === k);
  const mapPos: number[] = [];
  const headingCount = new Map<string, number>();
  const styleCount = new Map<string, number>();
  const greetings = new Map<string, number>();
  const lineLens: number[] = [];
  const chunks: number[] = [];
  let images = 0, stickers = 0, greeted = 0;
  for (const p of posts) {
    const idx = p.components.findIndex((c) => c.kind === "placesMap");
    if (idx >= 0 && p.components.length > 1) mapPos.push(idx / (p.components.length - 1));
    for (const c of p.components) {
      if (isHeadingQuote(c)) {
        const h = nonEmpty(c.lines)[0];
        headingCount.set(h, (headingCount.get(h) ?? 0) + 1);
        styleCount.set(c.layout, (styleCount.get(c.layout) ?? 0) + 1);
      }
      if (c.kind === "image" || c.kind === "imageStrip") images++;
      if (c.kind === "sticker") stickers++;
      if (c.kind === "text") {
        let run = 0;
        for (const l of c.lines) {
          if (l) { lineLens.push(l.length); run++; } else if (run) { chunks.push(run); run = 0; }
        }
        if (run) chunks.push(run);
      }
    }
    const first = p.components.find((c) => c.kind === "text" && nonEmpty(c.lines).length);
    const firstLine = first ? nonEmpty(first.lines)[0] : "";
    if (/안녕하세요/.test(firstLine)) {
      greeted++;
      greetings.set(firstLine, (greetings.get(firstLine) ?? 0) + 1);
    }
  }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]);
  return {
    posts: posts.length,
    tableRate: posts.filter((p) => has(p, "table")).length / n,
    mapRate: posts.filter((p) => has(p, "placesMap")).length / n,
    mapPosition: mapPos.length ? median(mapPos.map((x) => Math.round(x * 100))) / 100 : null,
    infoQuoteRate: posts.filter((p) => p.components.some(isInfoQuote)).length / n,
    headingExamples: top(headingCount).slice(0, 12).map(([h]) => h),
    headingStyle: top(styleCount)[0]?.[0] ?? null,
    greetingRate: greeted / n,
    greeting: top(greetings)[0]?.[0] ?? null,
    lineLength: median(lineLens),
    linesPerChunk: median(chunks),
    imagesPerPost: images / n,
    stickersPerPost: stickers / n,
  };
}

/**
 * 생성 프롬프트에 보여줄 "실제 글 예시". 사진·지도·스티커는 빼고, 빈 줄 없이 이어지는
 * 줄들은 한 문장으로 이어 붙인다(생성은 한 줄 한 문장으로 쓰고 발행 때 다시 짧게 줄바꿈하므로).
 * 소제목 인용구는 [[H]], 주소·영업시간 인용구는 [[정보]] — 생성 출력 형식과 같게 보여준다.
 */
export function renderExample(p: PostStructure, maxChars = 1800): string {
  const out: string[] = [];
  for (const c of p.components) {
    const lines = nonEmpty(c.lines);
    // 사진·지도·스티커는 코드가 알아서 넣으므로 예시에는 표시하지 않는다(모델이 "(사진)"을 글에 쓰지 않게)
    if (c.kind !== "text" && c.kind !== "quotation") continue;
    if (c.kind === "quotation") {
      if (isHeadingQuote(c)) out.push(`[[H]]${lines[0]}[[/H]]`);
      // 주소·영업시간만 정보 박스로, 나머지 인용구(가격표 등)는 일반 줄로 — 박스 남발 방지(사용자 요청)
      else if (isInfoQuote(c)) out.push("[[정보]]", ...lines, "[[/정보]]");
      else out.push(...lines);
      continue;
    }
    if (c.kind === "text") {
      let buf: string[] = [];
      const flush = () => { if (buf.length) out.push(buf.join(" ")); buf = []; };
      for (const l of c.lines) { if (l) buf.push(l); else flush(); }
      flush();
    }
  }
  let text = out.join("\n");
  if (text.length > maxChars) text = `${text.slice(0, maxChars)}\n(…이하 생략)`;
  return `# ${p.title}\n${text}`;
}

/** 말투 통계용 본문 텍스트(글 단위) */
export function postPlainText(p: PostStructure): string {
  return p.components.filter((c) => c.kind === "text" || c.kind === "quotation").flatMap((c) => nonEmpty(c.lines)).join("\n");
}
