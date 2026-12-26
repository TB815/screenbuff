/** What the work gives, or null if it throws, so a surprise can't leave a button loading forever. */
export async function orNull<T>(work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch {
    return null;
  }
}
