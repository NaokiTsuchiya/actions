import { execFileSync, spawnSync } from "node:child_process";
import { envWithoutInputs } from "./actions.ts";

const env = envWithoutInputs();

const show = (command: string, args: string[]): void => console.log(`$ ${[command, ...args].join(" ")}`);

export function exec(command: string, args: string[], extraEnv: NodeJS.ProcessEnv = {}): void {
  show(command, args);
  execFileSync(command, args, { stdio: "inherit", env: { ...env, ...extraEnv } });
}

export function tryExec(command: string, args: string[]): { ok: boolean; output: string } {
  show(command, args);
  const { status, stdout, stderr, error } = spawnSync(command, args, { encoding: "utf8", env });
  if (error) throw error;
  const output = `${stdout}${stderr}`;
  console.log(output);
  return { ok: status === 0, output };
}

export function gitFiles(...args: string[]): string[] {
  const listed = execFileSync("git", ["ls-files", "-z", ...args], { encoding: "utf8", env });
  return [...new Set(listed.split("\0").filter(Boolean))];
}
