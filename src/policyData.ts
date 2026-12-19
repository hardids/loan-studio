import bundled from "./policy.json" with { type: "json" };

// Empty history and region lists in the initial JSON must be able to grow.
type Snapshot = {
  zones: {
    checkedAt: string;
    hot: string[];
    regulated: string[];
    directory: Record<string, string>;
  };
  credit: typeof bundled.credit;
  stress: typeof bundled.stress;
};
type Policy = Snapshot & {
  history: {
    since: string;
    entries: { at: string; before: Snapshot; after: Snapshot }[];
  };
};

export let policy: Policy = bundled;

// Only called on Android, before importing the calculator. A session always
// uses the same set of districts, rules, timestamps and historical revisions.
export function selectPolicy(snapshot: Policy) {
  policy = snapshot;
}
