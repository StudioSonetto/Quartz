import { describe, expect, it } from "vitest";

describe("signPaths", () => {
  it("signs svg paths as downloads, others as before", async () => {
    const calls: [string[], unknown][] = [];
    const bucket = {
      list: async () => ({ data: [], error: null }),
      createSignedUrls: async (
        paths: string[],
        _ttl: number,
        options?: { download: boolean },
      ) => {
        calls.push([paths, options]);

        return {
          data: paths.map((path) => ({ path, signedUrl: `signed:${path}` })),
          error: null,
        };
      },
    };

    const signed = await signPaths(bucket, ["d/a.png", "d/logo.svg"]);

    expect(calls).toContainEqual([["d/a.png"], undefined]);
    expect(calls).toContainEqual([["d/logo.svg"], { download: true }]);
    expect(signed?.get("d/logo.svg")).toBe("signed:d/logo.svg");
    expect(signed?.size).toBe(2);
  });
});
