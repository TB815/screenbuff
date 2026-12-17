// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { UIProvider, WhereToWatch } from "./index";

afterEach(cleanup);
const wrap = (ui: React.ReactElement) => render(<UIProvider>{ui}</UIProvider>);

describe("WhereToWatch", () => {
  it("shows each line with the exact wording", () => {
    wrap(
      <WhereToWatch
        mine={["Netflix", "Hulu"]}
        streaming={["Max", "Peacock"]}
        rentOrBuy={["Apple TV", "Amazon Video"]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Where to watch" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Where to watch" })).toBeTruthy();
    expect(screen.getByText("On Netflix · one of your services")).toBeTruthy();
    expect(screen.getByText("On Hulu · one of your services")).toBeTruthy();
    expect(screen.getByText("Streaming on Max, Peacock")).toBeTruthy();
    expect(screen.getByText("Rent or buy on Apple TV, Amazon Video")).toBeTruthy();
    expect(screen.queryByText("Not streaming right now.")).toBeNull();
    expect(screen.getByText("Where to watch: data from JustWatch.")).toBeTruthy();
  });

  it("says when it isn't streaming anywhere", () => {
    wrap(<WhereToWatch mine={[]} streaming={[]} rentOrBuy={[]} />);
    expect(screen.getByText("Not streaming right now.")).toBeTruthy();
    expect(screen.getByText("Where to watch: data from JustWatch.")).toBeTruthy();
  });

  it("leaves out empty groups", () => {
    wrap(<WhereToWatch mine={[]} streaming={["Max"]} rentOrBuy={[]} />);
    expect(screen.getByText("Streaming on Max")).toBeTruthy();
    expect(screen.queryByText(/one of your services/)).toBeNull();
    expect(screen.queryByText(/Rent or buy/)).toBeNull();
  });
});
