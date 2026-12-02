/// Line icons for the iPad and iPhone shells, as the phone app draws them: the Tabler drawing
/// for each thing the desktop shows with an icon (Tabler Icons, MIT). Generated from the
/// Tabler outline set; nothing here is imported from a library.
import type { SVGProps } from "react";

function Line({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={24}
      height={24}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      {children}
    </svg>
  );
}

export function TSidebarCollapse(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12" />{" "}
      <path d="M9 4v16" /> <path d="M15 10l-2 2l2 2" />
    </Line>
  );
}

export function TSidebarExpand(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12" />{" "}
      <path d="M9 4v16" /> <path d="M14 10l2 2l-2 2" />
    </Line>
  );
}

export function TChevronLeft(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M15 6l-6 6l6 6" />
    </Line>
  );
}

export function TChevronRight(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M9 6l6 6l-6 6" />
    </Line>
  );
}

export function TChevronDown(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M6 9l6 6l6 -6" />
    </Line>
  );
}

export function TDashboard(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M5 4h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1" />{" "}
      <path d="M5 16h4a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1" />{" "}
      <path d="M15 12h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1" />{" "}
      <path d="M15 4h4a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1" />
    </Line>
  );
}

export function TCalendar(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12" />{" "}
      <path d="M16 3v4" /> <path d="M8 3v4" /> <path d="M4 11h16" />
    </Line>
  );
}

export function TTasks(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M9.615 20h-2.615a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8" />{" "}
      <path d="M14 19l2 2l4 -4" /> <path d="M9 8h4" /> <path d="M9 12h2" />
    </Line>
  );
}

export function TAssignments(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M9 5h-2a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-12a2 2 0 0 0 -2 -2h-2" />{" "}
      <path d="M9 5a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2a2 2 0 0 1 -2 2h-2a2 2 0 0 1 -2 -2" />{" "}
      <path d="M9 14l2 2l4 -4" />
    </Line>
  );
}

export function TPin(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M15 4.5l-4 4l-4 1.5l-1.5 1.5l7 7l1.5 -1.5l1.5 -4l4 -4" /> <path d="M9 15l-4.5 4.5" />{" "}
      <path d="M14.5 4l5.5 5.5" />
    </Line>
  );
}

export function TFeather(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M4 20l10 -10m0 -5v5h5m-9 -1v5h5m-9 -1v5h5m-5 -5l4 -4l4 -4" />{" "}
      <path d="M19 10c.638 -.636 1 -1.515 1 -2.486a3.515 3.515 0 0 0 -3.517 -3.514c-.97 0 -1.847 .367 -2.483 1m-3 13l4 -4l4 -4" />
    </Line>
  );
}

export function TFolder(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2" />
    </Line>
  );
}

export function TNotes(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M5 5a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2l0 -14" />{" "}
      <path d="M9 7l6 0" /> <path d="M9 11l6 0" /> <path d="M9 15l4 0" />
    </Line>
  );
}

export function TCourses(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M19 4v16h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h12" />{" "}
      <path d="M19 16h-12a2 2 0 0 0 -2 2" /> <path d="M9 8h6" />
    </Line>
  );
}

export function TSemesters(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12" />{" "}
      <path d="M16 3v4" /> <path d="M8 3v4" /> <path d="M4 11h16" /> <path d="M8 14v4" />{" "}
      <path d="M12 14v4" /> <path d="M16 14v4" />
    </Line>
  );
}

export function TSessions(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M3 5a1 1 0 0 1 1 -1h16a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-10" />{" "}
      <path d="M7 20h10" /> <path d="M9 16v4" /> <path d="M15 16v4" />
    </Line>
  );
}

export function TExams(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M11.795 21h-6.795a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v4" />{" "}
      <path d="M14 18a4 4 0 1 0 8 0a4 4 0 1 0 -8 0" /> <path d="M15 3v4" /> <path d="M7 3v4" />{" "}
      <path d="M3 11h16" /> <path d="M18 16.496v1.504l1 1" />
    </Line>
  );
}

export function TGrades(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M9 5h-2a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-12a2 2 0 0 0 -2 -2h-2" />{" "}
      <path d="M9 5a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2a2 2 0 0 1 -2 2h-2a2 2 0 0 1 -2 -2" />{" "}
      <path d="M9 17v-5" /> <path d="M12 17v-1" /> <path d="M15 17v-3" />
    </Line>
  );
}

export function TDecks(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M3.604 7.197l7.138 -3.109a.96 .96 0 0 1 1.27 .527l4.924 11.902a1 1 0 0 1 -.514 1.304l-7.137 3.109a.96 .96 0 0 1 -1.271 -.527l-4.924 -11.903a1 1 0 0 1 .514 -1.304l0 .001" />{" "}
      <path d="M15 4h1a1 1 0 0 1 1 1v3.5" />{" "}
      <path d="M20 6c.264 .112 .52 .217 .768 .315a1 1 0 0 1 .53 1.311l-2.298 5.374" />
    </Line>
  );
}

export function TFiles(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M14 3v4a1 1 0 0 0 1 1h4" />{" "}
      <path d="M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2" />
    </Line>
  );
}

export function TBookmark(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M18 7v14l-6 -4l-6 4v-14a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4" />
    </Line>
  );
}

export function TSearch(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0" /> <path d="M21 21l-6 -6" />
    </Line>
  );
}

export function TSynced(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M11 18.004h-4.343c-2.572 -.004 -4.657 -2.011 -4.657 -4.487c0 -2.475 2.085 -4.482 4.657 -4.482c.393 -1.762 1.794 -3.2 3.675 -3.773c1.88 -.572 3.956 -.193 5.444 1c1.488 1.19 2.162 3.007 1.77 4.769h.99c1.388 0 2.585 .82 3.138 2.007" />{" "}
      <path d="M15 19l2 2l4 -4" />
    </Line>
  );
}

export function TSplit(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12" />{" "}
      <path d="M12 4l0 16" />
    </Line>
  );
}

export function TGear(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065" />{" "}
      <path d="M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" />
    </Line>
  );
}

export function TClose(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M18 6l-12 12" /> <path d="M6 6l12 12" />
    </Line>
  );
}

export function TPlus(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M12 5l0 14" /> <path d="M5 12l14 0" />
    </Line>
  );
}

export function TDots(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />{" "}
      <path d="M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />{" "}
      <path d="M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />
    </Line>
  );
}

export function TFilter(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M4 4h16v2.172a2 2 0 0 1 -.586 1.414l-4.414 4.414v7l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227" />
    </Line>
  );
}

export function TSliders(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M12 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /> <path d="M4 6l8 0" /> <path d="M16 6l4 0" />{" "}
      <path d="M6 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /> <path d="M4 12l2 0" />{" "}
      <path d="M10 12l10 0" /> <path d="M15 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" />{" "}
      <path d="M4 18l11 0" /> <path d="M19 18l1 0" />
    </Line>
  );
}

export function TSchool(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M22 9l-10 -4l-10 4l10 4l10 -4v6" /> <path d="M6 10.6v5.4a6 3 0 0 0 12 0v-5.4" />
    </Line>
  );
}

export function TWifi(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M12 18l.01 0" /> <path d="M9.172 15.172a4 4 0 0 1 5.656 0" />{" "}
      <path d="M6.343 12.343a8 8 0 0 1 11.314 0" />{" "}
      <path d="M3.515 9.515c4.686 -4.687 12.284 -4.687 17 0" />
    </Line>
  );
}

export function TTrash(props: SVGProps<SVGSVGElement>) {
  return (
    <Line {...props}>
      <path d="M4 7l16 0" /> <path d="M10 11l0 6" /> <path d="M14 11l0 6" />{" "}
      <path d="M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12" />{" "}
      <path d="M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3" />
    </Line>
  );
}

export function TPlay(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width={24} height={24} fill="currentColor" aria-hidden {...props}>
      <path d="M6 4v16a1 1 0 0 0 1.524 .852l13 -8a1 1 0 0 0 0 -1.704l-13 -8a1 1 0 0 0 -1.524 .852z" />
    </svg>
  );
}
