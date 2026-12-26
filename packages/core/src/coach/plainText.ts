/**
 * The coach's words without Markdown's marks for bold and headings: the chat draws none, so they would stand there as
 * they are. A sum ("3*5", "3 ** 2") and a list ("* bench") keep their stars.
 */
export const plainText = (text: string): string =>
  text.replace(/^[ \t]*#{1,6}[ \t]+/gm, "").replace(/\*{2,}|_{2,}/g, (mark, at: number, all: string) => {
    const sides = [all[at - 1] ?? " ", all[at + mark.length] ?? " "];
    return sides.every((c) => /\s/.test(c)) || sides.every((c) => /\d/.test(c)) ? mark : "";
  });
