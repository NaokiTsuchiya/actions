import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { exec, gitFiles, tryExec } from "../lib/commands.ts";
import type { ChangedFile } from "../lib/pull-request.ts";
import { conflictingProviders, removeProviders, rootsToLock } from "../lib/terraform.ts";

const SOURCES = [":(glob)terraform/**/*.tf", ":(glob)terraform/**/.terraform.lock.hcl"];

const terraform = (...args: string[]): [string, string[]] => ["mise", ["exec", "--", "terraform", ...args]];

function lock(root: string, platforms: string[]): void {
  const providersLock = () =>
    tryExec(
      ...terraform(`-chdir=${root}`, "providers", "lock", "-no-color", ...platforms.map((p) => `-platform=${p}`)),
    );
  exec(...terraform(`-chdir=${root}`, "get", "-no-color"));
  const first = providersLock();
  if (first.ok) return;
  // providers lock は、制約と合わない版が lock ファイルにあると、選び直さずに落ちる
  const conflicts = conflictingProviders(first.output);
  if (conflicts.length === 0) throw new Error(`terraform providers lock が失敗 (${root})`);
  const file = `${root}/.terraform.lock.hcl`;
  writeFileSync(file, removeProviders(readFileSync(file, "utf8"), conflicts));
  if (!providersLock().ok) throw new Error(`terraform providers lock が失敗 (${root})`);
}

export function fixTerraform(changed: ChangedFile[], platforms: string[]): void {
  exec(...terraform("fmt", "-recursive", "terraform"));
  const files = new Map(
    gitFiles("--", ...SOURCES)
      .filter((path) => existsSync(path))
      .map((path) => [path, readFileSync(path, "utf8")]),
  );
  for (const root of rootsToLock(changed, files)) lock(root, platforms);
}
