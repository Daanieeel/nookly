/// What Nookly gives away. Each package has a page of its own under `/open-source`; the
/// icon packs show their pictures in a browser there. A new pack is an entry here, a text in
/// the dictionary under the same slug, and a browser in `components/open-source/browsers.tsx`.

export interface IconPack {
  /// The page's name in the address, and the key of its text in the dictionary.
  slug: string;
  /// What `npm install` takes.
  npm: string;
  github: string;
}

export const ICON_PACKS = [
  {
    slug: "glass-icons",
    npm: "@nookly/glass-icons",
    github: "https://github.com/Daanieeel/glass-icons",
  },
  {
    slug: "pebble-icons",
    npm: "@nookly/pebble-icons",
    github: "https://github.com/Daanieeel/nookly-icons/tree/main/pebble-icons",
  },
  {
    slug: "duotone-icons",
    npm: "@nookly/duotone-icons",
    github: "https://github.com/Daanieeel/nookly-icons/tree/main/duotone-icons",
  },
] as const satisfies readonly IconPack[];

export type PackSlug = (typeof ICON_PACKS)[number]["slug"];

export function packBySlug(slug: string): (typeof ICON_PACKS)[number] | undefined {
  return ICON_PACKS.find((pack) => pack.slug === slug);
}

export const npmUrl = (pack: IconPack) => `https://www.npmjs.com/package/${pack.npm}`;
export const installCommand = (pack: IconPack) => `npm install ${pack.npm}`;
