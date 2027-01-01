import "server-only";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium, type Browser } from "playwright";
import { DATA_DIR } from "@/lib/paths";

// 네이버 로그인을 "프로그램이 조종하지 않는 진짜 브라우저 창"에서 받는다.
//
// ⚠ 왜: Playwright가 띄운(조종하는) 창에서는 네이버가 보안문자·2차 인증 뒤에도 "다시 로그인해 주세요"로
//   되돌리며 로그인을 받아주지 않았고, QR 로그인은 숨은 브라우저에서 진행돼 승인 뒤 2차 인증 화면을
//   볼 수조차 없었다(사용자 PC 실측). 그래서 시스템 Edge를 그냥 실행해 사용자가 평소처럼 로그인·2차 인증을
//   끝내게 하고, 끝난 뒤에만 디버깅 포트로 붙어서 쿠키를 가져온다.
//   - 로그인 중에는 페이지에 붙지 않는다: 진행 상황은 /json/list(탭 주소 목록, HTTP)로만 본다.
//   - 전용 프로필(data/login-browser-profile)을 써서 로그인 기록이 남는다 → 다음엔 "같은 기기"로 인식.
//     사용자의 평소 Edge 프로필은 건드리지 않는다(또 기본 프로필은 디버깅 포트를 허용하지 않는다).

const PORT = 9333;
export const LOGIN_PROFILE_DIR = path.join(DATA_DIR, "login-browser-profile");

/** 시스템에 설치된 Edge(없으면 Chrome) 실행 파일. 환경변수 NAVER_LOGIN_BROWSER로 직접 지정할 수도 있다. */
export function findSystemBrowser(): string | null {
  const env = process.env;
  const candidates = [
    env.NAVER_LOGIN_BROWSER,
    env["ProgramFiles(x86)"] && path.join(env["ProgramFiles(x86)"]!, "Microsoft", "Edge", "Application", "msedge.exe"),
    env.ProgramFiles && path.join(env.ProgramFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Microsoft", "Edge", "Application", "msedge.exe"),
    env.ProgramFiles && path.join(env.ProgramFiles, "Google", "Chrome", "Application", "chrome.exe"),
    env["ProgramFiles(x86)"] && path.join(env["ProgramFiles(x86)"]!, "Google", "Chrome", "Application", "chrome.exe"),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe"),
  ].filter((p): p is string => Boolean(p));
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

/** 전용 프로필로 진짜 브라우저 창을 연다(이미 열려 있으면 그 창에 새 탭이 뜬다). */
export function launchRealBrowser(url: string, opts: { executable?: string; extraArgs?: string[] } = {}) {
  const exe = opts.executable ?? findSystemBrowser();
  if (!exe) throw new Error("Edge나 Chrome을 찾지 못했습니다.");
  fs.mkdirSync(LOGIN_PROFILE_DIR, { recursive: true });
  // turbopackIgnore: 실행 파일 경로가 동적이라 빌드가 프로젝트 전체를 추적하려는 경고를 끈다(로컬 전용 앱)
  const child = spawn(
    /*turbopackIgnore: true*/ exe,
    [`--user-data-dir=${LOGIN_PROFILE_DIR}`, `--remote-debugging-port=${PORT}`, "--no-first-run", "--no-default-browser-check", ...(opts.extraArgs ?? []), url],
    { detached: true, stdio: "ignore" },
  );
  child.unref();
}

export type TabInfo = { type: string; url: string };

/** 열린 탭 주소 목록. 브라우저가 없으면 null. (페이지에 붙지 않는 HTTP 조회라 로그인 화면에 영향 없음) */
export async function listTabs(): Promise<TabInfo[] | null> {
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/json/list`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return null;
    return ((await res.json()) as TabInfo[]).filter((t) => t.type === "page");
  } catch {
    return null;
  }
}

export function connectRealBrowser(): Promise<Browser> {
  return chromium.connectOverCDP(`http://127.0.0.1:${PORT}`, { timeout: 10000 });
}

/** 로그인 전용 창을 닫는다(연결돼 있지 않으면 잠깐 붙어서 닫는다). */
export async function closeRealBrowser(browser?: Browser | null) {
  const b = browser ?? (await connectRealBrowser().catch(() => null));
  if (!b) return;
  try {
    const session = await b.newBrowserCDPSession();
    await session.send("Browser.close");
  } catch {
    /* 이미 닫힘 */
  }
  await b.close().catch(() => {});
}

const isLoginPage = (u: string) => /^https?:\/\/nid\.naver\.com\//.test(u);
const isNaverMain = (u: string) => /^https?:\/\/(www\.|m\.)?naver\.com(\/|$)/.test(u);

/**
 * 로그인이 끝난 것 같은지(탭 주소만 보고): 로그인 페이지(nid.naver.com) 탭이 하나도 없고 네이버 메인 탭이 있을 때.
 * 2차 인증·보안문자·새 기기 확인은 모두 nid.naver.com에서 진행되므로 그동안은 끝난 것으로 보지 않는다.
 * 이미 로그인된 프로필이면 로그인 페이지가 곧바로 메인으로 넘어가므로 그것도 잡힌다. (쿠키로 한 번 더 확인)
 */
export function looksLoggedIn(tabs: TabInfo[]): boolean {
  return !tabs.some((t) => isLoginPage(t.url)) && tabs.some((t) => isNaverMain(t.url));
}
