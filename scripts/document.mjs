export function ensure(condition, message) {
  if (!condition) throw new Error(message);
}
export function compact(text) {
  return text.replace(/\s+/g, "");
}
export const attr = (node, name) =>
  node.attrs?.find((a) => a.name === name)?.value ?? "";
export const children = (node) =>
  node.childNodes?.filter((n) => n.tagName) ?? [];
export function find(root, tag, className) {
  const result = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (!node || ["script", "style", "template"].includes(node.tagName))
      continue;
    if (
      (!tag || node.tagName === tag) &&
      (!className || attr(node, "class").split(/\s+/).includes(className))
    )
      result.push(node);
    stack.push(...children(node).reverse());
  }
  return result;
}
export function content(node) {
  if (!node || ["script", "style", "template"].includes(node.tagName))
    return "";
  if (node.nodeName === "#text") return node.value;
  return node.childNodes?.map(content).join("") ?? "";
}
export function rows(table) {
  return find(table, "tr").map((tr) =>
    children(tr)
      .filter((cell) => ["td", "th"].includes(cell.tagName))
      .map((cell) => compact(content(cell))),
  );
}
export function date(input) {
  const iso = input.replaceAll("/", "-");
  const value = Date.parse(iso);
  ensure(
    /^\d{4}-\d\d-\d\d$/.test(iso) &&
      Number.isFinite(value) &&
      new Date(value).toISOString().slice(0, 10) === iso,
    "유효하지 않은 공시 날짜",
  );
  return iso;
}
