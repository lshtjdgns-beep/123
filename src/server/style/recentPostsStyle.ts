import "server-only";
import fs from "node:fs";
import path from "node:path";
import { styleProfilePath } from "@/lib/paths";
import { fetchPostHtml, fetchRecentPostRefs } from "../naver/blogStyleScraper";
import { listDrafts } from "../db/repositories/drafts";
import { analyzeStructure, parsePostHtml, postPlainText, renderExample, type PostStructure } from "./postStructure";
import { getLatestStyleProfileRow, saveStyleProfileRow } from "../db/repositories/styleProfiles";
import { buildPromptFragment, computeEndingStats, summarizeTone, type StyleProfile } from "./styleProfileBuilder";

export type StyleResult = {
  source: "fresh" | "saved" | "none";
  profile: StyleProfile | null;
  profileId: string | null;
  error: string | null;
};

export function loadSavedStyleProfile(blogId: string): { profile: StyleProfile; id: string } | null {
  const row = getLatestStyleProfileRow(blogId);
  const file = row?.profile_json_path ?? styleProfilePath(blogId);
  try {
    const profile = JSON.parse(fs.readFileSync(file, "utf-8")) as StyleProfile;
    return row ? { profile, id: row.id } : null;
  } catch {
    return null;
  }
}

const MAX_POSTS = 12; // 직접 쓴 최근 글을 이만큼까지 읽는다
const EXAMPLES = 3; // 생성 프롬프트에 보여줄 실제 글 예시 수

const normTitle = (t: string) => t.replace(/\s+/g, "");

/**
 * 직접 쓴 최근 글 → 말투·구성 프로필 생성/저장.
 * 예전엔 최근 3개 글을 읽어 말투 요약 몇 줄만 만들었는데, 그것만으로는 글쓴이처럼 쓰지 못했다(사용자 피드백).
 * 이제 최근 글 최대 12개를 구조째 읽고(인용구·지도·소제목·인사), 실제 글 예시 3개를 함께 넘긴다.
 * 이 프로그램이 만든 초안과 제목이 같은 글은 건너뛴다 — 프로그램 말투를 다시 학습하지 않게.
 */
export async function buildRecentPostsStyle(blogId: string, onProgress?: (msg: string) => void): Promise<StyleProfile> {
  onProgress?.("내 블로그 최근 글 목록 읽는 중…");
  const refs = await fetchRecentPostRefs(blogId, 30);
  const generated = new Set(listDrafts(1000).map((d) => normTitle(d.title)));
  const ownRefs = refs.filter((r) => !generated.has(normTitle(r.title)));
  const posts: PostStructure[] = [];
  for (const r of ownRefs) {
    if (posts.length >= MAX_POSTS) break;
    onProgress?.(`내 블로그 글 읽는 중 (${posts.length + 1}/${Math.min(MAX_POSTS, ownRefs.length)})…`);
    try {
      const p = parsePostHtml(await fetchPostHtml(blogId, r.postNo));
      if (!p.title) p.title = r.title;
      if (postPlainText(p).length > 100) posts.push(p);
    } catch (e) {
      console.warn("[style] 글 읽기 실패:", r.url, (e as Error).message);
    }
  }
  if (!posts.length) throw new Error("내 블로그의 최근 글을 읽지 못했습니다(비공개 글이거나 네트워크 오류).");

  onProgress?.(`말투 분석 중 (글 ${posts.length}개)…`);
  const endingStats = computeEndingStats(posts.map(postPlainText));
  const structure = analyzeStructure(posts);
  const examples = posts.slice(0, EXAMPLES).map((p) => renderExample(p, 1500));
  let toneSummary: string | null = null;
  try {
    toneSummary = await summarizeTone(posts.slice(0, 8).map((p) => ({ title: p.title, text: postPlainText(p) })));
  } catch (e) {
    console.warn("[style] 말투 요약 실패, 통계·예시만 사용:", (e as Error).message);
  }
  const titles = posts.map((p) => p.title);
  const profile: StyleProfile = {
    blogId,
    builtAt: new Date().toISOString(),
    postsUsed: posts.length,
    titles,
    endingStats,
    toneSummary,
    structure,
    examples,
    promptFragment: buildPromptFragment(endingStats, toneSummary, titles, structure, examples),
  };
  const file = styleProfilePath(blogId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(profile, null, 2), "utf-8");
  saveStyleProfileRow(blogId, file, toneSummary?.slice(0, 500) ?? null);
  return profile;
}

/** 파이프라인용: 새로 분석 → 실패하면 마지막 저장본 → 그것도 없으면 null(기본 톤) */
export async function resolveStyleProfile(blogId: string | null, onProgress?: (msg: string) => void): Promise<StyleResult> {
  if (!blogId) return { source: "none", profile: null, profileId: null, error: "활성 블로그 ID가 설정되지 않았습니다." };
  try {
    const profile = await buildRecentPostsStyle(blogId, onProgress);
    const row = getLatestStyleProfileRow(blogId);
    return { source: "fresh", profile, profileId: row?.id ?? null, error: null };
  } catch (e) {
    const saved = loadSavedStyleProfile(blogId);
    if (saved) return { source: "saved", profile: saved.profile, profileId: saved.id, error: (e as Error).message };
    return { source: "none", profile: null, profileId: null, error: (e as Error).message };
  }
}
