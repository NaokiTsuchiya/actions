import { readFileSync } from "node:fs";
import { input, requireEnv, run, setOutput } from "../lib/actions.ts";
import { autofixPlan } from "../lib/plan.ts";
import { changedFiles, pullRequestNumber } from "../lib/pull-request.ts";

await run(async () => {
  const files = await changedFiles({
    apiUrl: requireEnv("GITHUB_API_URL"),
    repository: requireEnv("GITHUB_REPOSITORY"),
    number: pullRequestNumber(JSON.parse(readFileSync(requireEnv("GITHUB_EVENT_PATH"), "utf8"))),
    token: input("github-token"),
  });
  const plan = autofixPlan(files);
  console.log(JSON.stringify(plan));
  setOutput("regenerate", String(plan.regenerate));
  setOutput("lock-mise", String(plan.lockMise));
});
