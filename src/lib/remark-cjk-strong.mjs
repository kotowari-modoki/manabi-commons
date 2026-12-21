// ABOUTME: remark plugin: turns **…** that Markdown left as plain text (closing ** after 「）」 etc. and before a letter) into bold.
// ABOUTME: CommonMark only closes ** when it is followed by a space or punctuation, which Japanese sentences rarely have.

const SKIP = new Set(['code', 'inlineCode', 'html', 'mdxFlowExpression', 'mdxTextExpression', 'mdxjsEsm', 'yaml', 'toml']);
const MARK = '**';

/**
 * Finds the next usable ** in a text node, starting at offset. A marker at the very edge of the node
 * counts when another node (such as <ruby>) sits on its inner side.
 */
function findMark(node, from, opening, neighbour = false) {
  if (node?.type !== 'text') return -1;
  let at = node.value.indexOf(MARK, from);
  while (at !== -1) {
    const before = node.value[at - 1];
    const after = node.value[at + 2];
    // Skip runs like *** or ****, and markers that hug a space on the inner side.
    const inRun = before === '*' || after === '*';
    const inner = opening ? after : before;
    if (!inRun && (inner === undefined ? neighbour : !/\s/.test(inner))) return at;
    at = node.value.indexOf(MARK, at + 1);
  }
  return -1;
}

function textNode(value) {
  return { type: 'text', value };
}

function bolden(children) {
  for (let i = 0; i < children.length; i += 1) {
    let open = findMark(children[i], 0, true, i + 1 < children.length);
    while (open !== -1) {
      // Look for the closing marker in this text node, then in the following siblings.
      let j = i;
      let close = findMark(children[i], open + 2, false);
      while (close === -1 && j + 1 < children.length) {
        j += 1;
        close = findMark(children[j], 0, false, true);
      }
      if (close === -1) break;

      const first = children[i].value;
      const last = children[j].value;
      const inner = i === j
        ? [textNode(first.slice(open + 2, close))]
        : [textNode(first.slice(open + 2)), ...children.slice(i + 1, j), textNode(last.slice(0, close))];
      const strong = { type: 'strong', children: inner.filter((n) => n.type !== 'text' || n.value !== '') };
      const replaced = [];
      if (open > 0) replaced.push(textNode(first.slice(0, open)));
      replaced.push(strong);
      const rest = last.slice(close + 2);
      if (rest) replaced.push(textNode(rest));
      children.splice(i, j - i + 1, ...replaced);

      // Continue after the new strong node, in the remaining text.
      i += open > 0 ? 1 : 0;
      if (!rest) break;
      i += 1;
      open = findMark(children[i], 0, true, i + 1 < children.length);
    }
  }
}

function walk(node) {
  if (!node || SKIP.has(node.type) || !Array.isArray(node.children)) return;
  bolden(node.children);
  for (const child of node.children) walk(child);
}

export default function remarkCjkStrong() {
  return (tree) => walk(tree);
}
