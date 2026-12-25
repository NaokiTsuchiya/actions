import { input, run, setOutput } from "../lib/actions.ts";
import { exec, gitFiles } from "../lib/commands.ts";
import { changedFiles, pullRequestFromEnv } from "../lib/pull-request.ts";
import { commitAndPush } from "./push.ts";
import { fixTerraform } from "./terraform.ts";

const GENERATED = ["mise.lock", ".github/workflows/actions.lock", ":(glob)terraform/**/README.md"];
const TERRAFORM = [":(glob)terraform/**/*.tf", ":(glob)terraform/**/.terraform.lock.hcl"];

await run(async () => {
  const token = input("github-token");
  const message = input("commit-message");
  const withTerraform = input("fix-terraform") === "true";

  if (input("lock-mise") === "true") exec("mise", ["lock"]);
  exec("mise", ["install"]);
  // generate:terraform-docs より後に置かないこと。README に載る provider の版は、lock ファイルから読まれる。
  if (withTerraform) {
    fixTerraform(await changedFiles(pullRequestFromEnv(token)), input("terraform-platforms").split(/\s+/u));
  }
  exec("mise", ["run", "generate:terraform-docs"]);
  exec("gh", ["actions-lock", "--no-narrow"], { GH_TOKEN: token });

  const targets = [...GENERATED, ...(withTerraform ? TERRAFORM : [])];
  const changed = gitFiles("--modified", "--others", "--exclude-standard", "--", ...targets);
  if (changed.length === 0) {
    console.log("生成ファイルに変更なし");
    setOutput("pushed", "false");
    return;
  }
  commitAndPush(changed, message);
  setOutput("pushed", "true");
});
