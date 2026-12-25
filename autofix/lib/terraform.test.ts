import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChangedFile } from "./pull-request.ts";
import { conflictingProviders, removeProviders, rootsToLock } from "./terraform.ts";

const FILES = new Map([
  ["terraform/a/.terraform.lock.hcl", ""],
  ["terraform/a/main.tf", 'module "m" {\n  source = "../modules/m"\n}\n'],
  ["terraform/a/terraform.tf", "terraform {\n  required_providers {\n  }\n}\n"],
  ["terraform/ab/.terraform.lock.hcl", ""],
  ["terraform/ab/main.tf", 'resource "x" "y" {}\n'],
  ["terraform/new/terraform.tf", 'terraform {\n  backend "s3" {}\n}\n'],
  ["terraform/modules/m/main.tf", 'module "n" {\n  source = "../n/"\n}\n'],
  ["terraform/modules/n/main.tf", 'resource "x" "y" {}\n'],
  ["terraform/modules/n/terraform.tf", "terraform {\n  required_providers {\n  }\n}\n"],
]);
const HARMLESS = '@@ -1 +1 @@\n-  name = "a"\n+  name = "b"';
const roots = (...changed: ChangedFile[]): string[] => rootsToLock(changed, FILES);

test("provider の制約か lock ファイルを変えた root だけを選ぶ", () => {
  assert.deepEqual(roots({ path: "terraform/a/terraform.tf", patch: HARMLESS }), ["terraform/a"]);
  assert.deepEqual(roots({ path: "terraform/ab/.terraform.lock.hcl", patch: HARMLESS }), ["terraform/ab"]);
  assert.deepEqual(roots({ path: "terraform/ab/main.tf", patch: HARMLESS }), []);
  assert.deepEqual(roots({ path: "terraform/a/README.md" }), []);
  assert.deepEqual(roots(), []);
});

test("module の制約を変えたら、直接か間接に呼ぶ root を選ぶ", () => {
  assert.deepEqual(roots({ path: "terraform/modules/n/terraform.tf", patch: HARMLESS }), ["terraform/a"]);
});

test("module の呼び出しや制約の行を足すか消したら選ぶ", () => {
  for (const line of ['+  source = "../modules/n"', '-  version = "~> 1.0"', "-  required_providers {"]) {
    assert.deepEqual(roots({ path: "terraform/ab/main.tf", patch: `@@ -1 +1 @@\n${line}` }), ["terraform/ab"], line);
  }
});

test("差分を読めない .tf は、制約が変わったものとして扱う", () => {
  assert.deepEqual(roots({ path: "terraform/ab/main.tf" }), ["terraform/ab"]);
});

test("rename では、元のディレクトリの root も選ぶ", () => {
  assert.deepEqual(roots({ path: "terraform/ab/x.tf", previousPath: "terraform/a/x.tf" }), [
    "terraform/a",
    "terraform/ab",
  ]);
});

test("lock ファイルのまだない root も選ぶ", () => {
  assert.deepEqual(roots({ path: "terraform/new/terraform.tf" }), ["terraform/new"]);
});

const conflict = (provider: string): string =>
  `│ - ${provider}: locked provider\n│ ${provider} 7.0.0 does not match configured\n│ version constraint 8.12.0; must use terraform init -upgrade\n`;

test("制約と合わない provider を、折り返された出力から取り出す", () => {
  const [google, aws] = ["registry.terraform.io/hashicorp/google", "registry.terraform.io/hashicorp/aws"];
  assert.deepEqual(conflictingProviders(conflict(google) + conflict(aws)), [google, aws]);
  assert.deepEqual(conflictingProviders("│ Error: Could not retrieve providers for locking\n"), []);
});

const block = (name: string): string =>
  `\nprovider "${name}" {\n  version = "1.0.0"\n  hashes = [\n    "h1:x",\n  ]\n}\n`;

test("指定した provider のブロックだけを消す", () => {
  const lock = `# header\n${block("r/a")}${block("r/b")}${block("r/c")}`;
  assert.equal(removeProviders(lock, ["r/b"]), `# header\n${block("r/a")}${block("r/c")}`);
  assert.equal(removeProviders(lock, []), lock);
  assert.throws(() => removeProviders(lock, ["r/d"]), /r\/d がない/u);
});
