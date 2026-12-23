/** Every word has to appear, in any order. */
export function matchesSearch(text: string, search: string): boolean {
  const target = text.toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => target.includes(word));
}
