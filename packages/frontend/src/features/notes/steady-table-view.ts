import { TableView } from "@tiptap/extension-table";
import type { Node as ProseNode } from "@tiptap/pm/model";

/// A table whose box on the page stays while its attributes change (its block id, its
/// pinned columns), so it stays scrolled where it was. TipTap's own view draws the table
/// anew on any such change, which starts it at its left edge again.
export class SteadyTableView extends TableView {
  override update(node: ProseNode): boolean {
    if (node.type !== this.node.type) return false;
    // TipTap's check compares with the node it last drew.
    this.node = node;
    return super.update(node);
  }
}
