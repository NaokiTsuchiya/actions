import assert from "node:assert/strict";
import { test } from "node:test";
import { autofixPlan } from "./plan.ts";

test("生成ファイルの元が変わらない PR では何もしない", () => {
  assert.deepEqual(autofixPlan(["src/Index.php", "docs/design.md"]), { regenerate: false, lockMise: false });
  assert.deepEqual(autofixPlan([]), { regenerate: false, lockMise: false });
});

test("Terraform や workflow の変更では、mise.lock は作り直さない", () => {
  for (const file of ["terraform/aws/org/main.tf", ".github/workflows/ci.yml"]) {
    assert.deepEqual(autofixPlan([file]), { regenerate: true, lockMise: false }, file);
  }
});

test("mise の設定か版が変わったら、mise.lock も作り直す", () => {
  for (const file of [".mise.toml", "mise.lock", ".github/actions/setup-mise/action.yml"]) {
    assert.deepEqual(autofixPlan([file]), { regenerate: true, lockMise: true }, file);
  }
});

test("名前が似ているだけのファイルを対象にしない", () => {
  assert.deepEqual(autofixPlan(["docs/.mise.toml", "mise.lock.bak", "src/terraform/x.php"]), {
    regenerate: false,
    lockMise: false,
  });
});
