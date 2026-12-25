import assert from "node:assert/strict";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { type TestContext, test } from "node:test";
import { promisify } from "node:util";

const ENTRY = join(import.meta.dirname, "index.ts");

const FAKE_MISE = `#!/bin/sh
echo "mise $*" >> "$CALLS"
if env | grep -q '^INPUT_'; then echo "INPUT leaked" >> "$CALLS"; fi
case "$*" in
  *"providers lock"*)
    cat terraform/a/.terraform.lock.hcl >> "$CALLS"
    if grep -q conflict terraform/a/.terraform.lock.hcl; then
      echo "- r/conflict: locked provider r/conflict 1.0.0 does not match configured version constraint 2.0.0" >&2
      exit 1
    fi
    exit "\${LOCK_EXIT:-0}" ;;
  *" fmt "*) echo 'formatted' > terraform/a/main.tf ;;
esac
case "$1" in
  lock) echo locked > mise.lock ;;
  run) if [ -n "$NEW_README" ]; then mkdir -p terraform/new && echo docs > terraform/new/README.md; echo x > unrelated.txt; fi ;;
esac
`;
const FAKE_GH = `#!/bin/sh
echo "gh $* token=$GH_TOKEN" >> "$CALLS"
exit "\${GH_EXIT:-0}"
`;

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "autofix-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const [bin, work, remote] = [join(root, "bin"), join(root, "work"), join(root, "remote.git")];
  const [calls, output] = [join(root, "calls"), join(root, "output")];
  mkdirSync(bin);
  for (const [name, body] of [
    ["mise", FAKE_MISE],
    ["gh", FAKE_GH],
  ] as const) {
    writeFileSync(join(bin, name), body);
    chmodSync(join(bin, name), 0o755);
  }
  writeFileSync(calls, "");
  writeFileSync(output, "");

  const env = {
    PATH: `${bin}${delimiter}${process.env.PATH}`,
    HOME: root,
    GIT_CONFIG_NOSYSTEM: "1",
    CALLS: calls,
    GITHUB_OUTPUT: output,
  };
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  git(root, "init", "-q", "--bare", "-b", "topic", remote);
  git(root, "clone", "-q", remote, work);
  git(work, "checkout", "-q", "-B", "topic");
  writeFileSync(join(work, "mise.lock"), "old\n");
  git(work, "add", ".");
  git(work, "-c", "user.name=t", "-c", "user.email=t@example.test", "commit", "-qm", "init");
  git(work, "push", "-q", "-u", "origin", "topic");

  return {
    root,
    work,
    remote,
    git,
    env: {
      ...env,
      "INPUT_GITHUB-TOKEN": "tok",
      "INPUT_COMMIT-MESSAGE": "chore: regen",
      "INPUT_LOCK-MISE": "false",
      "INPUT_FIX-TERRAFORM": "true",
      "INPUT_TERRAFORM-PLATFORMS": "linux_amd64 linux_arm64",
    },
    run: (extra: NodeJS.ProcessEnv) =>
      spawnSync(process.execPath, [ENTRY], {
        cwd: work,
        encoding: "utf8",
        env: {
          ...env,
          "INPUT_GITHUB-TOKEN": "tok",
          "INPUT_COMMIT-MESSAGE": "chore: regen",
          "INPUT_FIX-TERRAFORM": "false",
          "INPUT_TERRAFORM-PLATFORMS": "linux_amd64 linux_arm64",
          ...extra,
        },
      }),
    calls: () => readFileSync(calls, "utf8").trim().split("\n"),
    output: () => readFileSync(output, "utf8"),
  };
}

test("差分がなければ push しない", (t) => {
  const repo = setup(t);
  const result = repo.run({ "INPUT_LOCK-MISE": "false" });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(repo.calls(), [
    "mise install",
    "mise run generate:terraform-docs",
    "gh actions-lock --no-narrow token=tok",
  ]);
  assert.equal(repo.output(), "pushed=false\n");
  assert.equal(repo.git(repo.remote, "rev-list", "--count", "topic"), "1");
});

test("変わった生成ファイルと新しい README だけを push する", (t) => {
  const repo = setup(t);
  const result = repo.run({ "INPUT_LOCK-MISE": "true", NEW_README: "1" });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(repo.calls()[0], "mise lock");
  assert.equal(repo.output(), "pushed=true\n");
  assert.equal(repo.git(repo.remote, "log", "-1", "--format=%an %s", "topic"), "github-actions[bot] chore: regen");
  assert.equal(repo.git(repo.remote, "diff", "--name-only", "topic~1", "topic"), "mise.lock\nterraform/new/README.md");
});

test("途中で失敗したら push せずに落ちる", (t) => {
  const repo = setup(t);
  const result = repo.run({ "INPUT_LOCK-MISE": "true", GH_EXIT: "1" });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /::error::/u);
  assert.equal(repo.output(), "");
  assert.equal(repo.git(repo.remote, "rev-list", "--count", "topic"), "1");
});

test("ブランチが先に進んでいて push できなければ落ちる", (t) => {
  const repo = setup(t);
  writeFileSync(join(repo.remote, "hooks", "pre-receive"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const result = repo.run({ "INPUT_LOCK-MISE": "true" });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /::error::git push failed/u);
  assert.equal(repo.output(), "");
});

const provider = (name: string): string => `\nprovider "r/${name}" {\n  version = "1.0.0"\n}\n`;

async function runTerraform(t: TestContext, lock: string, extra: NodeJS.ProcessEnv = {}) {
  const repo = setup(t);
  mkdirSync(join(repo.work, "terraform", "a"), { recursive: true });
  writeFileSync(join(repo.work, "terraform/a/main.tf"), "unformatted\n");
  writeFileSync(join(repo.work, "terraform/a/.terraform.lock.hcl"), lock);
  repo.git(repo.work, "add", ".");
  repo.git(repo.work, "-c", "user.name=t", "-c", "user.email=t@example.test", "commit", "-qm", "terraform");
  repo.git(repo.work, "push", "-q");

  const server = createServer((_, response) =>
    response.end(JSON.stringify([{ filename: "terraform/a/.terraform.lock.hcl", patch: "@@ -1 +1 @@" }])),
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const event = join(repo.root, "event.json");
  writeFileSync(event, JSON.stringify({ pull_request: { number: 7 } }));
  const result = promisify(execFile)(process.execPath, [ENTRY], {
    cwd: repo.work,
    env: {
      ...repo.env,
      GITHUB_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      GITHUB_REPOSITORY: "o/r",
      GITHUB_EVENT_PATH: event,
      ...extra,
    },
  });
  return { repo, result };
}

test("Terraform を整形し、制約と合わない provider を lock ファイルから選び直して、1 つの commit で push する", async (t) => {
  const { repo, result } = await runTerraform(t, `# header\n${provider("keep")}${provider("conflict")}`);
  await result;
  const calls = repo.calls().filter((line) => line.startsWith("mise ") || line.startsWith("gh "));
  const lockCall =
    "mise exec -- terraform -chdir=terraform/a providers lock -no-color -platform=linux_amd64 -platform=linux_arm64";
  assert.deepEqual(calls, [
    "mise install",
    "mise exec -- terraform fmt -recursive terraform",
    "mise exec -- terraform -chdir=terraform/a get -no-color",
    lockCall,
    lockCall,
    "mise run generate:terraform-docs",
    "gh actions-lock --no-narrow token=tok",
  ]);
  assert.equal(repo.output(), "pushed=true\n");
  assert.equal(repo.git(repo.remote, "rev-list", "--count", "topic"), "3");
  assert.equal(
    repo.git(repo.remote, "diff", "--name-only", "topic~1", "topic"),
    "terraform/a/.terraform.lock.hcl\nterraform/a/main.tf",
  );
  assert.equal(
    repo.git(repo.remote, "show", "topic:terraform/a/.terraform.lock.hcl"),
    `# header\n${provider("keep")}`.trim(),
  );
});

test("provider の版の食い違いでない lock の失敗では、push せずに落ちる", async (t) => {
  const { repo, result } = await runTerraform(t, provider("keep"), { LOCK_EXIT: "1" });
  await assert.rejects(result, (error: { stdout?: string }) =>
    /::error::terraform providers lock が失敗 \(terraform\/a\)/u.test(error.stdout ?? ""),
  );
  assert.equal(repo.output(), "");
  assert.equal(repo.git(repo.remote, "rev-list", "--count", "topic"), "2");
});
