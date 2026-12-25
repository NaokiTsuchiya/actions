import { dirname, normalize } from "node:path/posix";
import type { ChangedFile } from "./pull-request.ts";

const LOCK_FILE = ".terraform.lock.hcl";
const BACKEND = /^\s*(?:backend\s+"|cloud\s*\{)/mu;
const LOCAL_SOURCE = /^\s*source\s*=\s*"(\.\.?\/[^"]*)"/gmu;
const CONSTRAINT_CHANGE = /^[-+]\s*(?:source|version|required_providers)\b/mu;

type Files = ReadonlyMap<string, string>;

const isLockFile = (path: string): boolean => path.endsWith(`/${LOCK_FILE}`);

function localModules(dir: string, files: Files): string[] {
  return [...files]
    .filter(([path]) => path.endsWith(".tf") && dirname(path) === dir)
    .flatMap(([, content]) => [...content.matchAll(LOCAL_SOURCE)])
    .map(([, source = ""]) => normalize(`${dir}/${source}`).replace(/\/$/u, ""));
}

function withModules(root: string, files: Files): Set<string> {
  const dirs = new Set([root]);
  for (const dir of dirs) {
    for (const module of localModules(dir, files)) dirs.add(module);
  }
  return dirs;
}

function changesProviders({ path, patch }: ChangedFile, files: Files): boolean {
  if (isLockFile(path)) return true;
  if (!path.endsWith(".tf")) return false;
  return patch === undefined || CONSTRAINT_CHANGE.test(patch) || /\brequired_providers\b/u.test(files.get(path) ?? "");
}

export function rootsToLock(changed: ChangedFile[], files: Files): string[] {
  const roots = new Set(
    [...files].filter(([path, content]) => isLockFile(path) || BACKEND.test(content)).map(([path]) => dirname(path)),
  );
  const dirs = new Set(
    changed
      .filter((file) => changesProviders(file, files))
      .flatMap(({ path, previousPath }) => (previousPath === undefined ? [path] : [path, previousPath]))
      .map((path) => dirname(path)),
  );
  return [...roots].filter((root) => [...withModules(root, files)].some((dir) => dirs.has(dir))).sort();
}

export function conflictingProviders(output: string): string[] {
  const text = output.replace(/[│\s]+/gu, " ");
  return [...text.matchAll(/locked provider (\S+) \S+ does not match configured version constraint/gu)].flatMap(
    (match) => match.slice(1),
  );
}

export function removeProviders(lock: string, providers: string[]): string {
  return providers.reduce((content, provider) => {
    const header = `\nprovider "${provider}" {\n`;
    if (!content.includes(header)) throw new Error(`lock ファイルに ${provider} がない`);
    const start = content.indexOf(header);
    const end = content.indexOf("\n}\n", start) + "\n}\n".length;
    return `${content.slice(0, start)}${content.slice(end)}`;
  }, lock);
}
