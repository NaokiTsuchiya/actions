import assert from "node:assert/strict";
import { test } from "node:test";
import { changedFiles, pullRequestNumber } from "./pull-request.ts";

const pr = { apiUrl: "https://api.example.test", repository: "o/r", number: 7, token: "t" };

test("最後のページまで読む", async () => {
  const names = Array.from({ length: 100 }, (_, i) => `docs/${i}.md`);
  const pages = [names, ["terraform/main.tf"]];
  const urls: string[] = [];
  const fetcher: typeof fetch = async (url) => {
    urls.push(String(url));
    return Response.json((pages[urls.length - 1] ?? []).map((filename) => ({ filename })));
  };
  assert.deepEqual(
    (await changedFiles(pr, fetcher)).map(({ path }) => path),
    [...names, "terraform/main.tf"],
  );
  assert.deepEqual(urls, [
    "https://api.example.test/repos/o/r/pulls/7/files?per_page=100&page=1",
    "https://api.example.test/repos/o/r/pulls/7/files?per_page=100&page=2",
  ]);
});

test("rename の元のパスと patch も読む", async () => {
  const items = [
    { filename: "b.tf", previous_filename: "a.tf" },
    { filename: "c.tf", patch: "@@ -1 +1 @@" },
  ];
  assert.deepEqual(await changedFiles(pr, async () => Response.json(items)), [
    { path: "b.tf", previousPath: "a.tf" },
    { path: "c.tf", patch: "@@ -1 +1 @@" },
  ]);
});

test("API の失敗や想定外の形を、変更なしとして扱わない", async () => {
  await assert.rejects(
    changedFiles(pr, async () => new Response("", { status: 502 })),
    /HTTP 502/u,
  );
  await assert.rejects(
    changedFiles(pr, async () => Response.json({ message: "x" })),
    /配列でない/u,
  );
  await assert.rejects(
    changedFiles(pr, async () => Response.json([{}])),
    /形が想定と違う/u,
  );
});

test("PR の番号をイベントから読む", () => {
  assert.equal(pullRequestNumber({ pull_request: { number: 7 } }), 7);
  assert.throws(() => pullRequestNumber({ ref: "refs/heads/main" }), /pull_request/u);
});
