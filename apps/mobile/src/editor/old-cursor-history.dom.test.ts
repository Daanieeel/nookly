/**
 * @jest-environment jsdom
 */
import "../test/jsdom-globals.ts";
import { ySyncPlugin } from "@tiptap/y-tiptap";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import * as Y from "yjs";
import { pageSchema } from "./schema.ts";

/// Earlier versions kept a history of cursor moves inside each page, which only ever grew.
/// The editor now removes it, and must remove nothing else.
const OLD_HISTORY = "__tiptap_position_migrations:default";

function editor(doc: Y.Doc) {
  const host = document.createElement("div");
  document.body.append(host);
  return new EditorView(host, {
    state: EditorState.create({
      schema: pageSchema,
      plugins: [ySyncPlugin(doc.getXmlFragment("default"))],
    }),
  });
}

/// A page as an earlier version saved it: text, other shared data and the old history.
function oldPage() {
  const doc = new Y.Doc();
  const line = new Y.XmlElement("paragraph");
  line.insert(0, [new Y.XmlText("everything I wrote")]);
  doc.getXmlFragment("default").insert(0, [line]);
  doc.getMap("meta").set("kept", "yes");
  doc.getMap(OLD_HISTORY).set("1:1", { client: 1, transfers: [], seen: [] });
  return doc;
}

describe("a page saved by an earlier version", () => {
  it("keeps all its content when opened, and loses only the old cursor history", () => {
    const doc = oldPage();
    const view = editor(doc);
    expect(view.state.doc.textContent).toBe("everything I wrote");
    expect(doc.getXmlFragment("default").toString()).toContain("everything I wrote");
    expect(doc.getMap("meta").toJSON()).toEqual({ kept: "yes" });
    expect(doc.getMap(OLD_HISTORY).size).toBe(0);
  });

  it("keeps all its content when an older device writes history while it is open", () => {
    const doc = new Y.Doc();
    const view = editor(doc);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(oldPage()), "remote");
    expect(view.state.doc.textContent).toBe("everything I wrote");
    expect(doc.getMap("meta").toJSON()).toEqual({ kept: "yes" });
    expect(doc.getMap(OLD_HISTORY).size).toBe(0);
  });
});
