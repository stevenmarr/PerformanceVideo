/** Where the design screen puts each part of the work. */

export const REVIEW_TABS = [
  { id: "draw", label: "Drawing", key: "1", hint: "The canvas." },
  { id: "patch", label: "Patch", key: "2", hint: "The cable list for this show." },
  { id: "pull", label: "Cables", key: "3", hint: "Pull list and one row per run." },
  { id: "network", label: "IP / VLAN", key: "4", hint: "Addresses and VLANs." },
  { id: "signal", label: "Signal", key: "5", hint: "Path and latency." },
  { id: "check", label: "Check", key: "6", hint: "Cables that cannot lock." },
] as const;

export type ReviewTab = (typeof REVIEW_TABS)[number]["id"];

export function reviewFromKey(key: string): ReviewTab | null {
  return REVIEW_TABS.find((tab) => tab.key === key)?.id ?? null;
}

export const SHOW_NAV = [
  { to: "/", label: "Shows" },
  { to: "/draw", label: "Design" },
  { to: "/library", label: "Catalog" },
] as const;

export const CANVAS_SHORTCUTS = [
  { keys: "Ctrl or Command + S", action: "Save the show" },
  { keys: "Ctrl or Command + Z", action: "Undo" },
  { keys: "Ctrl or Command + Shift + Z, or Ctrl + Y", action: "Redo" },
  { keys: "Ctrl or Command + D", action: "Duplicate the selection" },
  { keys: "Ctrl or Command + K", action: "Manufacturer search" },
  { keys: "Delete or Backspace", action: "Remove the selection" },
  { keys: "G", action: "Focus the gear search" },
  { keys: "F", action: "Fit the drawing on screen" },
  { keys: "1 through 6", action: "Drawing, Patch, Cables, IP / VLAN, Signal, Check" },
  { keys: "?", action: "Open this list" },
  { keys: "Space", action: "Pan the canvas" },
  { keys: "Escape", action: "Cancel a selection marquee" },
] as const;

export type FeatureMove = { feature: string; before: string; after: string };

/** Plain-language map of where each feature lived, and where it lives now. */
export function featureMoves(): FeatureMove[] {
  return [
    { feature: "Show list", before: "Studio welcome and one Open button", after: "Shows page, one row per drawing" },
    { feature: "New design", before: "New, in the drawing toolbar", after: "Shows page and the show bar" },
    { feature: "Open a show", before: "Unlabeled dropdown in the drawing toolbar", after: "Shows page and the Show menu in the show bar" },
    { feature: "Show name", before: "Unlabeled field beside the dropdown", after: "Name field in the show bar" },
    { feature: "Save", before: "Toolbar pill", after: "Primary button in the show bar, with the saved state" },
    { feature: "Undo and redo", before: "Toolbar pills", after: "Show bar" },
    { feature: "90° cables", before: "Toolbar pill", after: "Show bar toggle" },
    { feature: "Export, print, CSV, JSON", before: "Inside the patch overlay", after: "Export menu, and the same actions on the Patch and Cables tabs" },
    { feature: "Add gear by search", before: "Library dialog, Devices overlay, gear bar, and right-click", after: "Left gear library. Right-click still drops a box on a point." },
    { feature: "Manufacturer catalog", before: "Devices overlay", after: "Manufacturer search, from the gear library. Ctrl+K still opens it." },
    { feature: "Saved models, favorites, edit", before: "Library dialog", after: "Saved models, from the gear library" },
    { feature: "Type / manufacturer / model columns", before: "Gear bar across the canvas", after: "Type columns, in the Advanced menu, inside the gear library" },
    { feature: "Build a custom module", before: "Build, in the toolbar", after: "Gear library and the Advanced menu" },
    { feature: "Describe a system", before: "Describe, in the toolbar", after: "Advanced menu, when the server allows it" },
    { feature: "Unit ID, IP, notes", before: "Side or bottom dock, only after selecting one box", after: "Right inspector" },
    { feature: "Cable type, length, notes", before: "Right-click pop-up only", after: "Right inspector. The right-click pop-up remains." },
    { feature: "Group, ungroup, save as system", before: "Header Group button and a footer chip per group", after: "Inspector, under Groups" },
    { feature: "Remove selection", before: "Filled Remove button in the toolbar", after: "Inspector, Delete key, and the right-click menu" },
    { feature: "Patch sheet", before: "Patch pill, covering the drawing", after: "Patch tab under the canvas" },
    { feature: "Pull list", before: "Pull list pill, covering the drawing", after: "Cables tab under the canvas" },
    { feature: "IP and VLAN", before: "Network overlay", after: "IP / VLAN tab under the canvas" },
    { feature: "Signal and latency", before: "Signal overlay", after: "Signal tab under the canvas" },
    { feature: "Design check", before: "Check overlay", after: "Check tab under the canvas" },
    { feature: "Shortcuts", before: "Shortcuts pill, full page", after: "Advanced menu, and the ? key" },
    { feature: "Zoom, fit, map", before: "Footer mixed with group chips", after: "Corner of the canvas" },
    { feature: "Delete drawing", before: "Footer link", after: "Advanced menu" },
    { feature: "Gear catalog editor", before: "Library in the top nav", after: "Catalog page. Same /library route." },
    { feature: "Title block", before: "Top nav", after: "Account menu. Same /company route." },
    { feature: "Password and email", before: "Password link in the header", after: "Account menu. Same /account route." },
    { feature: "Admin", before: "Top nav, for admin accounts", after: "Account menu. Same /admin route." },
  ];
}
