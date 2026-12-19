import { describe, expect, it, vi } from "vitest";
import type { ScreenbuffClient } from "./client";
import { caseContentLines } from "./moderation";
import { reportContent, reportErrorCopy, safetyErrorFrom } from "./safety";

describe("ideas in reports and moderation", () => {
  it("shows an idea's title and details", () => {
    expect(caseContentLines("idea", { id: "4", title: "A light mode", body: "Please." })).toEqual([
      "A light mode",
      "Please.",
    ]);
    expect(caseContentLines("idea", { title: "A light mode", body: null })).toEqual([
      "A light mode",
    ]);
  });
  it("reports an idea by its id", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    const client = { rpc } as unknown as ScreenbuffClient;
    await reportContent(client, { kind: "idea", id: 4 }, "spam", null);
    expect(rpc).toHaveBeenCalledWith("report_content", {
      p_kind: "idea",
      p_id: "4",
      p_reason: "spam",
      p_note: null,
    });
  });
  it("tells an unreportable idea apart from your own", () => {
    const team = safetyErrorFrom({ message: "cannot_report" });
    expect(team?.reason).toBe("cannot_report");
    expect(reportErrorCopy(team)).toBe("This can't be reported.");
    expect(safetyErrorFrom({ message: "cannot_report_own" })?.reason).toBe("cannot_report_own");
  });
});
