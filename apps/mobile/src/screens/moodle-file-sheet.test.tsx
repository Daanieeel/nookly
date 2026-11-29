import { createSpace, fileWithOrigin, importFileWithDetails, listFiles } from "@nookly/shared/data";
import { fireEvent, waitFor } from "expo-router/testing-library";
import { type MoodleAnswers, SITE, connected } from "../test/fake-moodle.tsx";
import { renderScreens, testData } from "../test/render.tsx";
import { MoodleFileSheet } from "./MoodleFileSheet.tsx";

const SLIDES = {
  type: "file",
  filename: "lecture1.pdf",
  filesize: 2048,
  timemodified: 1_700_000_000,
  fileurl: `${SITE}/pluginfile.php/1/lecture1.pdf?forcedownload=1`,
};
const ORIGIN = `moodle:${SITE}/pluginfile.php/1/lecture1.pdf`;

const ANSWERS: MoodleAnswers = {
  core_enrol_get_users_courses: [{ id: 1, shortname: "ALG", fullname: "Algorithms" }],
  core_course_get_contents: [
    {
      id: 10,
      name: "Week 1",
      modules: [
        { id: 100, name: "Lecture 1", modname: "resource", contents: [SLIDES] },
        {
          id: 103,
          name: "Reading",
          modname: "page",
          contents: [{ type: "file", filename: "index.html", fileurl: `${SITE}/index.html` }],
        },
        {
          id: 104,
          name: "Website",
          modname: "url",
          contents: [{ type: "url", filename: "site", fileurl: SITE }],
        },
      ],
    },
  ],
};

async function open() {
  const moodle = connected(ANSWERS);
  const data = testData();
  const spaceId = await createSpace(data.db, "Uni", "#3b82f6");
  const picked: string[] = [];
  const onClose = jest.fn();
  const screen = await renderScreens(
    {
      index: moodle.wrap(
        <MoodleFileSheet
          open
          spaceId={spaceId}
          onPick={(rows) => picked.push(rows)}
          onClose={onClose}
        />,
      ),
    },
    data,
  );
  await fireEvent.press(await screen.findByRole("radio", { name: /Algorithms/ }));
  return { screen, data, spaceId, picked, onClose };
}

describe("picking a Moodle file for a File block", () => {
  it("lists a course's files, without links and pages", async () => {
    const { screen } = await open();
    expect(await screen.findByRole("radio", { name: /Lecture 1/ })).toBeTruthy();
    expect(screen.getByText("Week 1")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: /Reading|index\.html/ })).toBeNull();
    expect(screen.queryByRole("radio", { name: /Website/ })).toBeNull();
  });

  it("goes back to the courses", async () => {
    const { screen } = await open();
    await fireEvent.press(await screen.findByRole("button", { name: "Back to Courses" }));
    expect(await screen.findByRole("radio", { name: /Algorithms/ })).toBeTruthy();
  });

  it("imports the picked file into the page's Space and hands it to the block", async () => {
    const { screen, data, spaceId, picked } = await open();
    await fireEvent.press(await screen.findByRole("radio", { name: /Lecture 1/ }));
    expect(picked).toEqual([]);
    await fireEvent.press(await screen.findByRole("button", { name: "Import" }));
    await waitFor(() => expect(picked).toHaveLength(1));
    const id = await fileWithOrigin(data.db, ORIGIN);
    expect(picked).toEqual([`[Lecture 1.pdf](mention:${id})`]);
    expect(await listFiles(data.db, spaceId)).toHaveLength(1);
  });

  it("hands over a file imported before, without a second copy", async () => {
    const moodle = connected(ANSWERS);
    const data = testData();
    const spaceId = await createSpace(data.db, "Uni", "#3b82f6");
    const id = await importFileWithDetails(data.db, spaceId, {
      filename: "lecture1.pdf",
      localPath: "file:///files/lecture1.pdf",
      title: "My slides",
      origin: ORIGIN,
      labelIds: [],
      newLabels: [],
      attachTo: [],
    });
    const picked: string[] = [];
    const screen = await renderScreens(
      {
        index: moodle.wrap(
          <MoodleFileSheet
            open
            spaceId={spaceId}
            onPick={(rows) => picked.push(rows)}
            onClose={() => {}}
          />,
        ),
      },
      data,
    );
    await fireEvent.press(await screen.findByRole("radio", { name: /Algorithms/ }));
    await fireEvent.press(await screen.findByRole("radio", { name: /Lecture 1.*In Nookly/ }));
    await waitFor(() => expect(picked).toEqual([`[My slides](mention:${id})`]));
    expect(await listFiles(data.db, spaceId)).toHaveLength(1);
  });
});
