/**
 * What the work gives, or null if it throws, so a surprise can't leave a button loading forever.
 * `report` gets what was thrown, and nothing else: no address, code or token.
 */
export async function orNull<T>(
  work: () => Promise<T>,
  report: (error: unknown) => void,
): Promise<T | null> {
  try {
    return await work();
  } catch (error) {
    report(error);
    return null;
  }
}
