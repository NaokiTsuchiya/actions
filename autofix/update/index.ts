import { execFileSync } from "node:child_process";
import { envWithoutInputs, input, run, setOutput } from "../lib/actions.ts";

const GENERATED = ["mise.lock", ".github/workflows/actions.lock", ":(glob)terraform/**/README.md"];
const BOT = "github-actions[bot]";
const BOT_EMAIL = "41898282+github-actions[bot]@users.noreply.github.com";

const env = envWithoutInputs();

function exec(command: string, args: string[], extraEnv: NodeJS.ProcessEnv = {}): void {
  console.log(`$ ${[command, ...args].join(" ")}`);
  execFileSync(command, args, { stdio: "inherit", env: { ...env, ...extraEnv } });
}

function changedGeneratedFiles(): string[] {
  const args = ["ls-files", "-z", "--modified", "--others", "--exclude-standard", "--", ...GENERATED];
  const listed = execFileSync("git", args, { encoding: "utf8", env });
  return [...new Set(listed.split("\0").filter(Boolean))];
}

await run(() => {
  const token = input("github-token");
  const message = input("commit-message");

  if (input("lock-mise") === "true") exec("mise", ["lock"]);
  exec("mise", ["install"]);
  exec("mise", ["run", "generate:terraform-docs"]);
  exec("gh", ["actions-lock", "--no-narrow"], { GH_TOKEN: token });

  const changed = changedGeneratedFiles();
  if (changed.length === 0) {
    console.log("生成ファイルに変更なし");
    setOutput("pushed", "false");
    return;
  }
  exec("git", ["config", "user.name", BOT]);
  exec("git", ["config", "user.email", BOT_EMAIL]);
  exec("git", ["add", "--", ...changed]);
  exec("git", ["commit", "-m", message]);
  try {
    exec("git", ["push"]);
  } catch {
    throw new Error("git push failed. The PR branch may have been updated concurrently. Re-run this workflow.");
  }
  setOutput("pushed", "true");
});
