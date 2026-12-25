import { exec } from "../lib/commands.ts";

const BOT = "github-actions[bot]";
const BOT_EMAIL = "41898282+github-actions[bot]@users.noreply.github.com";

export function commitAndPush(files: string[], message: string): void {
  exec("git", ["config", "user.name", BOT]);
  exec("git", ["config", "user.email", BOT_EMAIL]);
  exec("git", ["add", "--", ...files]);
  exec("git", ["commit", "-m", message]);
  try {
    exec("git", ["push"]);
  } catch {
    throw new Error("git push failed. The PR branch may have been updated concurrently. Re-run this workflow.");
  }
}
