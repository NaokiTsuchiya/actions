import { input, run, setOutput } from "../lib/actions.ts";
import { autofixPlan } from "../lib/plan.ts";
import { changedFiles, pullRequestFromEnv } from "../lib/pull-request.ts";

await run(async () => {
  const files = await changedFiles(pullRequestFromEnv(input("github-token")));
  const plan = autofixPlan(files.map(({ path }) => path));
  console.log(JSON.stringify(plan));
  setOutput("regenerate", String(plan.regenerate));
  setOutput("lock-mise", String(plan.lockMise));
});
