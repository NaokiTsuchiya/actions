import { readFileSync } from "node:fs";
import { requireEnv } from "./actions.ts";

export interface PullRequest {
  apiUrl: string;
  repository: string;
  number: number;
  token: string;
}

export interface ChangedFile {
  path: string;
  previousPath?: string;
  // GitHub は、大きい差分と、中身の変わらない rename に patch を付けない
  patch?: string;
}

const PER_PAGE = 100;

export function pullRequestNumber(event: unknown): number {
  if (typeof event === "object" && event !== null && "pull_request" in event) {
    const pr = event.pull_request;
    if (typeof pr === "object" && pr !== null && "number" in pr && typeof pr.number === "number") return pr.number;
  }
  throw new Error("pull_request のイベントで動かす");
}

function changedFile(item: unknown): ChangedFile {
  if (typeof item === "object" && item !== null && "filename" in item && typeof item.filename === "string") {
    return {
      path: item.filename,
      ...("previous_filename" in item && typeof item.previous_filename === "string"
        ? { previousPath: item.previous_filename }
        : {}),
      ...("patch" in item && typeof item.patch === "string" ? { patch: item.patch } : {}),
    };
  }
  throw new Error(`PR のファイルの形が想定と違う: ${JSON.stringify(item)}`);
}

export async function changedFiles(pr: PullRequest, fetcher: typeof fetch = fetch): Promise<ChangedFile[]> {
  const files: ChangedFile[] = [];
  for (let page = 1; ; page++) {
    const url = `${pr.apiUrl}/repos/${pr.repository}/pulls/${pr.number}/files?per_page=${PER_PAGE}&page=${page}`;
    const response = await fetcher(url, {
      headers: { accept: "application/vnd.github+json", authorization: `Bearer ${pr.token}` },
    });
    if (!response.ok) throw new Error(`PR のファイルの一覧を取れない: HTTP ${response.status}`);
    const items: unknown = await response.json();
    if (!Array.isArray(items)) throw new Error("PR のファイルの一覧が配列でない");
    files.push(...items.map(changedFile));
    if (items.length < PER_PAGE) return files;
  }
}

export function pullRequestFromEnv(token: string): PullRequest {
  return {
    apiUrl: requireEnv("GITHUB_API_URL"),
    repository: requireEnv("GITHUB_REPOSITORY"),
    number: pullRequestNumber(JSON.parse(readFileSync(requireEnv("GITHUB_EVENT_PATH"), "utf8"))),
    token,
  };
}
