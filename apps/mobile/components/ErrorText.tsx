import { Body } from "@screenbuff/ui";

/** What went wrong, read out as it appears. Nothing when there is no error. */
export function ErrorText({ children }: { children: string | null | undefined }) {
  if (!children) return null;
  return (
    <Body role="alert" color="$danger">
      {children}
    </Body>
  );
}
