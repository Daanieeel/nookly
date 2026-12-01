/// Writes `src/motion.css`. Run it after changing a table in `motion/`.

import { motionCss } from "../motion/css.ts";

const file = new URL("../src/motion.css", import.meta.url).pathname;
await Bun.write(file, motionCss());
await Bun.$`bun x oxfmt ${file}`.quiet();
console.log("wrote src/motion.css");
