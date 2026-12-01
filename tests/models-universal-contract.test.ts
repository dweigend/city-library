import { expect, test } from "bun:test";
import type { ModelContractResult } from "./fixtures/model-contract-worker.ts";

const modelDirectory = new URL("../models/", import.meta.url).pathname;
const modelSlugs = new Set(Array.from(new Bun.Glob("*/model.ts").scanSync(modelDirectory), path => path.split("/")[0]!));
const uiSlugs = new Set(Array.from(new Bun.Glob("*/ui.ts").scanSync(modelDirectory), path => path.split("/")[0]!));
const slugs = [...new Set([...modelSlugs, ...uiSlugs])].sort();

test("the catalog contains 166 complete model and UI pairs", () => {
  expect(slugs).toHaveLength(166);
  expect(modelSlugs).toEqual(uiSlugs);
});

let results: ReadonlyMap<string, Promise<ModelContractResult>> | undefined;
for (const slug of slugs) {
  test(`${slug}: setup, replay, observation isolation and UI entry`, async () => {
    results ??= checkModels(slugs);
    const result = await results.get(slug);
    if (!result) throw new Error("Model check did not run");
    if (result.error !== null) throw new Error(result.error);
  }, 60_000);
}

test("130 catalog models advertise seed inputs", async () => {
  results ??= checkModels(slugs);
  const completed = await Promise.all(results.values());
  expect(completed.filter(result => result.seeded)).toHaveLength(130);
}, 60_000);

function checkModels(slugs: readonly string[]): ReadonlyMap<string, Promise<ModelContractResult>> {
  // The full test runner already runs other files in parallel.
  const workerCount = process.env.CITY_LIBRARY_PARALLEL_TESTS === "1" ? 1 : 2;
  const shards = Array.from({ length: workerCount }, () => new Map<string, PromiseWithResolvers<ModelContractResult>>());
  const results = new Map<string, Promise<ModelContractResult>>();
  for (const [index, slug] of slugs.entries()) {
    const result = Promise.withResolvers<ModelContractResult>();
    results.set(slug, result.promise);
    shards[index % shards.length]!.set(slug, result);
  }

  for (const pending of shards) {
    const worker = new Worker(new URL("./fixtures/model-contract-worker.ts", import.meta.url), { name: "model contracts" });
    worker.addEventListener("message", ({ data }: MessageEvent<ModelContractResult>) => {
      pending.get(data.slug)?.resolve(data);
      pending.delete(data.slug);
      if (pending.size === 0) worker.terminate();
    });
    worker.addEventListener("error", event => {
      for (const [slug, result] of pending) result.resolve({ slug, error: event.message || "Model worker failed" });
      worker.terminate();
    });
    worker.postMessage([...pending.keys()]);
  }
  return results;
}
