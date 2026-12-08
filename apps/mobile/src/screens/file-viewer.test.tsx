import { addFile, addFileLink, createSpace, getFile } from "@nookly/shared/data";
import { fireEvent, waitFor, within } from "expo-router/testing-library";
import { useEffect } from "react";
import { View } from "react-native";
import type { FileViewProps } from "../../modules/nookly-file-viewer/src/index.tsx";
import type { FileViewer } from "../ui/file-viewer.tsx";
import { readingData } from "../test/text-reader.ts";
import {
  barLabels,
  pressBarButton,
  renderScreens,
  testData,
  waitUntilGone,
} from "../test/render.tsx";
import { EntityScreen } from "./EntityScreen.tsx";
import { viewerFor } from "./file-kinds.ts";
import { FileViewerScreen } from "./FileViewer.tsx";
import { FileRows } from "./FileScreens.tsx";

// This build's own viewer, standing in for the native one (PDFKit, Quick Look): what it was
// asked to show.
const standIn: FileViewer = {
  available: true,
  View: (props) => (
    <View
      accessibilityLabel={props.accessibilityLabel}
      testID={`viewer ${props.query ?? ""}`}
      // @ts-expect-error: what it was asked for, read back by the tests.
      thumbnails={props.thumbnails}
    />
  ),
  thumbnail: async () => null,
  hasPassword: async () => false,
  unlocks: async () => false,
};

/// A viewer shown a PDF whose password is "secret".
function LockedStandIn(props: FileViewProps) {
  const { password, onLocked } = props;
  useEffect(() => {
    if (password !== "secret") onLocked?.();
  }, [password, onLocked]);
  return <View testID={`opened ${password ?? ""}`} />;
}
const lockedViewer: FileViewer = {
  ...standIn,
  View: LockedStandIn,
  unlocks: async (_uri, password) => password === "secret",
};

async function oneFile(name: string, path = `file:///docs/files/aaa-${name}`) {
  const data = testData();
  const space = await createSpace(data.db, "Uni", "#3b82f6");
  const id = await addFile(data.db, space, name, path);
  return { data, space, id };
}

describe("which viewer a file opens in", () => {
  it("shows text and code as text, and everything else as the system shows it", async () => {
    const { data, space } = await oneFile("notes.pdf");
    const kinds = await Promise.all(
      [
        "notes.pdf",
        "essay.docx",
        "budget.xlsx",
        "photo.heic",
        "talk.mp4",
        "main.ts",
        "read.md",
      ].map(async (name) =>
        viewerFor(
          (await getFile(data.db, await addFile(data.db, space, name, `file:///x/${name}`)))!,
        ),
      ),
    );
    expect(kinds).toEqual(["pdf", "system", "system", "system", "system", "text", "text"]);
  });

  it("has nothing to show for a link or a file still on its way", async () => {
    const { data, space, id } = await oneFile("slides.pptx");
    data.driver.rows("UPDATE files SET local_path = NULL, blob = 'abc' WHERE entity_id = ?", id);
    expect(viewerFor((await getFile(data.db, id))!)).toBe("none");
    const link = await addFileLink(data.db, space, "https://www.dropbox.com/s/abc/Report.pdf?dl=0");
    expect(viewerFor((await getFile(data.db, link))!)).toBe("none");
  });
});

describe("the file viewer", () => {
  it("opens from the file's page", async () => {
    const { data, id } = await oneFile("notes.pdf");
    const screen = await renderScreens(
      {
        "entity/[id]": () => <EntityScreen id={id} />,
        "file/[id]": () => <FileViewerScreen id={id} />,
      },
      data,
      `/entity/${id}`,
    );
    await fireEvent.press(await screen.findByRole("button", { name: "View notes.pdf" }));
    expect(screen.getPathname()).toBe(`/file/${id}`);
  });

  it("asks for the password of a locked PDF, and makes it searchable", async () => {
    const { data, id } = await oneFile("letter.pdf");
    const phone = readingData(data);
    const screen = await renderScreens(
      { "file/[id]": () => <FileViewerScreen id={id} /> },
      phone,
      `/file/${id}`,
      { fileViewer: lockedViewer },
    );

    expect(await screen.findByText("This file has a password")).toBeTruthy();
    expect(barLabels(screen)).not.toContain("Search");
    await fireEvent.press(screen.getByRole("button", { name: "Enter Password" }));
    await fireEvent.changeText(await screen.findByLabelText("Password"), "secret");
    await fireEvent.press(screen.getByRole("button", { name: "Unlock" }));

    expect(await screen.findByTestId("opened secret")).toBeTruthy();
    await waitUntilGone(() => screen.queryByText("This file has a password"));
    expect(phone.unlocked).toEqual([id]);
  });

  it("offers sharing in the bar, and search for a PDF", async () => {
    const { data, id } = await oneFile("notes.pdf");
    const screen = await renderScreens(
      { "file/[id]": () => <FileViewerScreen id={id} /> },
      data,
      `/file/${id}`,
      { fileViewer: standIn },
    );
    await screen.findByLabelText("notes.pdf");
    expect(barLabels(screen)).toEqual(expect.arrayContaining(["Search", "Share"]));
  });

  // A tablet's page has no system bar: the desktop's PDF toolbar sits over the pages (6.13),
  // with the page strip beside them where the page is wide.
  it("keeps a tablet's search, pages and share in its own toolbar", async () => {
    const { data, id } = await oneFile("notes.pdf");
    const screen = await renderScreens(
      { "file/[id]": () => <FileViewerScreen id={id} /> },
      data,
      `/file/${id}`,
      { fileViewer: standIn, width: 1194, height: 834 },
    );
    const toolbar = within(await screen.findByTestId("file-toolbar"));
    expect(toolbar.getByRole("button", { name: "Share File" })).toBeTruthy();
    expect(screen.getByTestId("viewer ").props.thumbnails).toBe(true);
    await fireEvent.press(toolbar.getByRole("button", { name: "Hide Pages" }));
    expect(screen.getByTestId("viewer ").props.thumbnails).toBe(false);
    await fireEvent.press(toolbar.getByRole("button", { name: "Search in File" }));
    expect(await screen.findByLabelText("Search the PDF")).toBeTruthy();
  });

  it("shows Office documents and the rest as the system does", async () => {
    const { data, id } = await oneFile("essay.docx");
    const screen = await renderScreens(
      { "file/[id]": () => <FileViewerScreen id={id} /> },
      data,
      `/file/${id}`,
      { fileViewer: standIn },
    );
    expect(await screen.findByLabelText("essay.docx")).toBeTruthy();
    expect(barLabels(screen)).toContain("Share");
    expect(barLabels(screen)).not.toContain("Search");
  });

  it("searches a PDF from the bar", async () => {
    const { data, id } = await oneFile("notes.pdf");
    const screen = await renderScreens(
      { "file/[id]": () => <FileViewerScreen id={id} /> },
      data,
      `/file/${id}`,
      { fileViewer: standIn },
    );
    await pressBarButton(screen, "Search");
    await fireEvent.changeText(await screen.findByLabelText("Search the PDF"), "lemma");
    expect(await screen.findByTestId("viewer lemma")).toBeTruthy();
  });

  it("offers the file to other apps where this build cannot show it", async () => {
    const { data, id } = await oneFile("essay.docx");
    const screen = await renderScreens(
      { "file/[id]": () => <FileViewerScreen id={id} /> },
      data,
      `/file/${id}`,
      { fileViewer: { ...standIn, available: false } },
    );
    expect(await screen.findByRole("button", { name: "Open In…" })).toBeTruthy();
    expect(barLabels(screen)).toContain("Share");
    expect(barLabels(screen)).not.toContain("Search");
  });
});

// The Files list showed a picture only for images; the desktop shows the first page of a
// PDF, a frame of a video and an Office document's own picture too.
describe("the Files list's thumbnails", () => {
  const withThumbs: FileViewer = {
    ...standIn,
    thumbnail: async (uri) => `file:///thumbs/${uri.split("/").pop()}.png`,
  };

  it("shows each file's picture where the desktop does, in the grid and in the list", async () => {
    const data = testData();
    const space = await createSpace(data.db, "Uni", "#3b82f6");
    for (const name of ["notes.pdf", "talk.mp4", "essay.docx", "read.md"]) {
      await addFile(data.db, space, name, `file:///docs/files/${name}`);
    }
    const screen = await renderScreens({ index: () => <FileRows spaceId={space} /> }, data, "/", {
      fileViewer: withThumbs,
    });
    await waitFor(() => expect(screen.getAllByTestId("file-thumb")).toHaveLength(3));
    const uris = screen.getAllByTestId("file-thumb").map((n) => n.props.source.uri);
    expect(uris.sort()).toEqual([
      "file:///thumbs/essay.docx.png",
      "file:///thumbs/notes.pdf.png",
      "file:///thumbs/talk.mp4.png",
    ]);
  });

  // A picture the phone has not made a thumbnail of yet stays the kind's icon: the file
  // itself is drawn at its full size, which for a few dozen photos is more than the phone has.
  it("waits for a picture's thumbnail instead of drawing the whole file", async () => {
    const data = testData();
    const space = await createSpace(data.db, "Uni", "#3b82f6");
    await addFile(data.db, space, "photo.jpg", "file:///docs/files/photo.jpg");
    const asked: { finish: ((uri: string) => void) | null } = { finish: null };
    const slow: FileViewer = {
      ...standIn,
      thumbnail: () => new Promise<string>((resolve) => (asked.finish = resolve)),
    };
    const screen = await renderScreens({ index: () => <FileRows spaceId={space} /> }, data, "/", {
      fileViewer: slow,
    });
    expect(await screen.findByRole("button", { name: "photo.jpg" })).toBeTruthy();
    expect(screen.queryByTestId("file-thumb")).toBeNull();
    await waitFor(() => expect(asked.finish).not.toBeNull());
    asked.finish?.("file:///thumbs/photo.jpg.png");
    await waitFor(() =>
      expect(screen.getByTestId("file-thumb").props.source.uri).toBe(
        "file:///thumbs/photo.jpg.png",
      ),
    );
  });

  it("makes only a few thumbnails at a time", async () => {
    const data = testData();
    const space = await createSpace(data.db, "Uni", "#3b82f6");
    for (let i = 0; i < 12; i++) {
      await addFile(data.db, space, `doc${i}.pdf`, `file:///docs/files/doc${i}.pdf`);
    }
    let running = 0;
    let most = 0;
    const counting: FileViewer = {
      ...standIn,
      thumbnail: async (uri) => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, 10));
        running -= 1;
        return `file:///thumbs/${uri.split("/").pop()}.png`;
      },
    };
    const screen = await renderScreens({ index: () => <FileRows spaceId={space} /> }, data, "/", {
      fileViewer: counting,
    });
    await waitFor(() => expect(screen.getAllByTestId("file-thumb")).toHaveLength(12), {
      timeout: 3000,
    });
    expect(most).toBeLessThanOrEqual(3);
  });

  // The system draws a File with a password as a large padlock.
  it("shows a large lock for a file with a password", async () => {
    const data = testData();
    const space = await createSpace(data.db, "Uni", "#3b82f6");
    for (const name of ["notes.pdf", "essay.docx"]) {
      await addFile(data.db, space, name, `file:///docs/files/${name}`);
    }
    const screen = await renderScreens({ index: () => <FileRows spaceId={space} /> }, data, "/", {
      fileViewer: { ...withThumbs, hasPassword: async (uri) => uri.endsWith("essay.docx") },
    });
    expect(await screen.findByLabelText("Has a password")).toBeTruthy();
    await waitFor(() => expect(screen.getAllByTestId("file-thumb")).toHaveLength(1));
    expect(screen.getByTestId("file-thumb").props.source.uri).toBe("file:///thumbs/notes.pdf.png");
  });
});
