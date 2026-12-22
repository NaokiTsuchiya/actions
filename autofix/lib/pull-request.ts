export interface PullRequest {
  apiUrl: string;
  repository: string;
  number: number;
  token: string;
}

const PER_PAGE = 100;

export function pullRequestNumber(event: unknown): number {
  if (typeof event === "object" && event !== null && "pull_request" in event) {
    const pr = event.pull_request;
    if (typeof pr === "object" && pr !== null && "number" in pr && typeof pr.number === "number") return pr.number;
  }
  throw new Error("pull_request のイベントで動かす");
}

function filename(item: unknown): string {
  if (typeof item === "object" && item !== null && "filename" in item && typeof item.filename === "string") {
    return item.filename;
  }
  throw new Error(`PR のファイルの形が想定と違う: ${JSON.stringify(item)}`);
}

export async function changedFiles(pr: PullRequest, fetcher: typeof fetch = fetch): Promise<string[]> {
  const files: string[] = [];
  for (let page = 1; ; page++) {
    const url = `${pr.apiUrl}/repos/${pr.repository}/pulls/${pr.number}/files?per_page=${PER_PAGE}&page=${page}`;
    const response = await fetcher(url, {
      headers: { accept: "application/vnd.github+json", authorization: `Bearer ${pr.token}` },
    });
    if (!response.ok) throw new Error(`PR のファイルの一覧を取れない: HTTP ${response.status}`);
    const items: unknown = await response.json();
    if (!Array.isArray(items)) throw new Error("PR のファイルの一覧が配列でない");
    files.push(...items.map(filename));
    if (items.length < PER_PAGE) return files;
  }
}
