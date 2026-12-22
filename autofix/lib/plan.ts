const GENERATED_FROM = /^(?:\.mise\.toml$|mise\.lock$|terraform\/|\.github\/)/u;
const MISE_LOCK_FROM = new Set([".mise.toml", "mise.lock", ".github/actions/setup-mise/action.yml"]);

export interface Plan {
  regenerate: boolean;
  lockMise: boolean;
}

export function autofixPlan(files: string[]): Plan {
  return {
    regenerate: files.some((file) => GENERATED_FROM.test(file)),
    lockMise: files.some((file) => MISE_LOCK_FROM.has(file)),
  };
}
