import { describe, expect, it } from "vitest";
import { assetPolicyStatements } from "../../scripts/assetPolicy";

describe("assetPolicyStatements", () => {
  const sql = assetPolicyStatements().join("\n");

  it("ties each uploadable extension to its type", () => {
    expect(sql).toContain("when 'png' then 'image/png'");
    expect(sql).toContain("when 'mov' then 'video/quicktime'");
  });

  it("still accepts octet-stream, which older uploads carry and browsers only download", () => {
    expect(sql).toContain("metadata->>'mimetype' = 'application/octet-stream'");
  });

  it("refuses route-only formats, even as octet-stream", () => {
    expect(sql).not.toContain("when 'svg'");
    expect(sql).toContain("not in ('svg')");
  });

  it("guards inserts and updates as a restrictive policy on assets only", () => {
    expect(sql.match(/as restrictive/g)).toHaveLength(2);
    expect(sql).toContain("for insert to authenticated");
    expect(sql).toContain("for update to authenticated");
    expect(sql).toContain("bucket_id <> 'assets'");
  });
});
