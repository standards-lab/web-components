// The capture description web-tooling's web-screenshots bin reads for mise run screenshots: each
// specimen page under examples/, whole in tiles, then its named states, each in a viewport of its
// own, after the keys that reach it; and the profiles it is captured in.
// See README.md

import type {
  DescribedPage,
  DescribedState,
  Description,
  Step,
} from "@standards-lab/web-tooling/screenshots.js";

import { DEFAULTS, colors, spaces, types } from "../test/browser/support/profiles.ts";
import { served } from "../test/browser/support/served.ts";

const docked = { width: 1280, height: 800 };
const narrow = { width: 390, height: 844 };

const openedByEnter =
  (dir: "ltr" | "rtl"): Step =>
  async (page) => {
    await page.evaluate(`document.documentElement.dir = "${dir}"`);
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.evaluate(`document.querySelector("#open-documents").focus()`);
    const enter = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
    await page.cdp("Input.dispatchKeyEvent", { type: "keyDown", ...enter, text: "\r" });
    await page.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...enter });
    await page.evaluate(`(async () => {
      const dialog = document.querySelector("sl-drawer").shadowRoot.querySelector("dialog");
      await Promise.all(dialog.getAnimations({ subtree: true }).map((a) => a.finished));
    })()`);
  };

const tabToHint: Step = async (page) => {
  const key = { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 };
  await page.cdp("Input.dispatchKeyEvent", { type: "keyDown", ...key });
  await page.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...key });
  await page.evaluate(`(async () => {
    let active = document.activeElement;
    while (active.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    const hint = active.getRootNode().getElementById(active.getAttribute("interestfor"));
    while (!hint.matches(":popover-open")) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    await Promise.all(hint.getAnimations().map((a) => a.finished));
  })()`);
};

const modalOpened =
  (then?: Step): Step =>
  async (page) => {
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.evaluate(`(async () => {
      const drawer = document.querySelector("#outline");
      document.querySelector("#open-outline").click();
      await drawer.updateComplete;
      const dialog = drawer.shadowRoot.querySelector("dialog");
      await Promise.all(dialog.getAnimations({ subtree: true }).map((a) => a.finished));
    })()`);
    await then?.(page);
  };

const pressed =
  (key: "s" | "?", dialog: string, then?: Step): Step =>
  async (page) => {
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    const press =
      key === "s"
        ? { key: "s", code: "KeyS", windowsVirtualKeyCode: 83 }
        : { key: "?", code: "Slash", windowsVirtualKeyCode: 191, modifiers: 8 };
    await page.cdp("Input.dispatchKeyEvent", {
      type: "keyDown",
      ...press,
      text: key,
      unmodifiedText: key,
    });
    await page.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...press });
    await page.evaluate(`(async () => {
      const dialog = document.querySelector("${dialog}");
      while (!dialog.open) await new Promise((resolve) => requestAnimationFrame(resolve));
      const hosts = dialog.querySelectorAll("sl-settings, sl-shortcuts");
      await Promise.all([...hosts].map((host) => host.updateComplete));
      const settled = () => {
        const active = document.activeElement;
        return dialog.contains(active) && (!active.shadowRoot || active.shadowRoot.activeElement);
      };
      while (!settled()) await new Promise((resolve) => requestAnimationFrame(resolve));
    })()`);
    await then?.(page);
  };

const scrolledTo =
  (section: string, caption: string, codeLines?: string): Step =>
  async (page) => {
    await page.evaluate(`(async () => {
      if (${JSON.stringify(codeLines ?? null)}) {
        document.documentElement.setAttribute("data-code-lines", ${JSON.stringify(codeLines)});
      }
      const figure = [...document.querySelectorAll("${section} figure")].find((state) =>
        state.querySelector("figcaption").textContent.startsWith(${JSON.stringify(caption)}));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      document.querySelector("[data-focus-start]")?.removeAttribute("data-focus-start");
      figure.scrollIntoView({ block: "start" });
    })()`);
  };

const sourceShown =
  (section: string, caption: string, codeLines?: string): Step =>
  async (page) => {
    await scrolledTo(section, caption, codeLines)(page);
    await page.evaluate(`(async () => {
      const viewer = [...document.querySelectorAll("${section} figure")].find((state) =>
        state.querySelector("figcaption").textContent.startsWith(${JSON.stringify(caption)}))
        .querySelector("sl-artifact-viewer");
      viewer.shadowRoot.querySelector(".view:last-child input").click();
      await viewer.updateComplete;
    })()`);
  };

const commandsListed =
  (section: string): Step =>
  async (page) => {
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.evaluate(`(async () => {
      const figure = [...document.querySelectorAll("${section} figure")].find((state) =>
        state.querySelector("figcaption").textContent.startsWith("A hundred commands"));
      document.querySelector("[data-focus-start]")?.removeAttribute("data-focus-start");
      figure.scrollIntoView({ block: "end" });
      const composer = figure.querySelector("sl-composer");
      composer.shadowRoot.querySelector(".offer").click();
      await composer.updateComplete;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    })()`);
  };

const focused = (
  page: string,
  states: [name: string, caption: string, figure: string, codeLines?: string][],
): DescribedState[] => [
  { name: page, full: true },
  ...states.flatMap(([name, caption, figure, codeLines]): DescribedState[] => [
    {
      name: `${page}-${name}`,
      caption: `${caption}, at 1280px`,
      viewport: docked,
      full: false,
      open: scrolledTo("#states", figure, codeLines),
    },
    {
      name: `${page}-${name}-narrow`,
      caption: `${caption}, at 390px`,
      viewport: narrow,
      full: false,
      open: scrolledTo("#narrow", figure, codeLines),
    },
  ]),
];

const LONG_LINES = "Long unbroken lines";
const HOST_PAGE = "A host's page, with preview";

const focusedStates: Record<string, DescribedState[]> = {
  "chat-thread": focused("chat-thread", [
    ["code-wrap", "the chat thread's long code lines, wrapped by default", LONG_LINES],
    [
      "code-scroll",
      "the chat thread's long code lines, kept whole under scroll",
      LONG_LINES,
      "scroll",
    ],
    ["show-item", "the chat thread opened at an item by showItem", "A held thread opened at its"],
    ["actions-words", "the chat thread's item actions as words", "Item actions as words: "],
    ["actions-glyphs", "the chat thread's item actions as glyphs", "Item actions as glyphs: "],
    [
      "actions-words-long",
      "the chat thread's item actions as words beside a long unbroken line",
      "Item actions as words beside",
    ],
    [
      "actions-glyphs-long",
      "the chat thread's item actions as glyphs beside a long unbroken line",
      "Item actions as glyphs beside",
    ],
    ["labels", "the chat thread's labels beside the role", "Labels beside the role"],
    [
      "label-long",
      "the chat thread's 129-character label and a short one, with item actions",
      "A 129-character label",
    ],
    ["images", "the chat thread's 4000×300 and 300×4000 images", "Images: a 4000×300"],
    [
      "image-caption",
      "the chat thread's captioned image in a function output",
      "A captioned image in a function output",
    ],
    ["clip-message", "the chat thread's clips in a user's message and in a reply", "Clips: a WAV"],
    [
      "clip-output",
      "the chat thread's captioned clip in a function output",
      "A captioned clip in a function output",
    ],
    [
      "image-and-clip",
      "the chat thread's image and clip in one message, each with a caption that wraps",
      "An image and a clip in one message",
    ],
    ["media-url", "the chat thread's image and clip by URL", "An image and a clip by URL"],
    [
      "media-failed",
      "the chat thread's image and clip whose URLs fail, said in their place",
      "An image and a clip whose URLs fail",
    ],
    [
      "artifacts",
      "the chat thread's links to saved artifacts under their outputs' lines",
      "Saved artifacts under their outputs' lines",
    ],
    [
      "artifacts-alone",
      "the chat thread's links to saved artifacts, the calls hidden",
      "Saved artifacts alone",
    ],
    [
      "artifacts-long",
      "the chat thread's five artifacts with 200-character names",
      "Five artifacts with",
    ],
    [
      "compactions",
      "the chat thread's compactions, with and without estimates and summaries",
      "Compactions: the line",
    ],
    [
      "compaction-open",
      "the chat thread's compaction, its summary opened",
      "A compaction's summary, opened",
    ],
    [
      "compaction-long",
      "the chat thread's compaction, its summary of 300 lines opened",
      "A compaction's summary of 300 lines",
    ],
    [
      "compaction-word",
      "the chat thread's 200-character word in a compaction's summary and in a message",
      "A 200-character word in",
    ],
    [
      "compaction-three",
      "the chat thread's three compactions in one thread",
      "Three compactions in one thread",
    ],
  ]),
  "artifact-viewer": [
    ...focused("artifact-viewer", [
      ["page", "the artifact viewer's page of a hundred sections, made by a host", HOST_PAGE],
      ["page-loading", "the artifact viewer's page still coming", "A host's page still coming"],
      [
        "page-message",
        "the artifact viewer's message in place of a page",
        "A host's message in place of a page",
      ],
      ["page-message-long", "the artifact viewer's long message", "A host's long message"],
    ]),
    ...(
      [
        ["", "wrapped", undefined],
        ["-scroll", "kept whole under scroll", "scroll"],
      ] as const
    ).flatMap(([suffix, how, codeLines]): DescribedState[] => [
      {
        name: `artifact-viewer-page-source${suffix}`,
        caption: `the source of the artifact viewer's page, its long lines ${how}, at 1280px`,
        viewport: docked,
        full: false,
        open: sourceShown("#states", HOST_PAGE, codeLines),
      },
      {
        name: `artifact-viewer-page-source${suffix}-narrow`,
        caption: `the source of the artifact viewer's page, its long lines ${how}, at 390px`,
        viewport: narrow,
        full: false,
        open: sourceShown("#narrow", HOST_PAGE, codeLines),
      },
    ]),
  ],
  composer: [
    ...focused("composer", [
      ["min-rows", "the composer at min-rows 2, empty and typed", "min-rows 2, empty"],
      [
        "attachments-long",
        "the composer's ten attachments with 200-character names",
        "Ten attachments",
      ],
      ["refusals", "the composer's refused files, each with its reason", "Refused:"],
      [
        "refusals-by-type",
        "the composer's files refused for size, by the general limit and by audio's own",
        "Refused for size",
      ],
      [
        "command-chosen",
        "the composer's chosen command beside four attachments with long names",
        "A command with a 64-character name",
      ],
    ]),
    {
      name: "composer-commands",
      caption: "the composer's list of a hundred commands, open, at 1280px",
      viewport: docked,
      full: false,
      open: commandsListed("#states"),
    },
    {
      name: "composer-commands-narrow",
      caption: "the composer's list of a hundred commands, open, at 390px",
      viewport: narrow,
      full: false,
      open: commandsListed("#narrow"),
    },
  ],
  "stage-timeline": focused("stage-timeline", [
    ["incomplete", "the stage timeline's incomplete stage", "Incomplete: "],
  ]),
  "call-decisions": focused("call-decisions", [
    ["conditions", "the call decisions' conditions", "A call with a condition"],
    ["warning", "the call decisions' warnings", "A call with a warning"],
  ]),
};

const frameless: Step = async (page) => {
  await page.evaluate(`(async () => {
    document.querySelector("#frameless").click();
    await document.querySelector("#documents").updateComplete;
  })()`);
};

const drawerStates: DescribedState[] = [
  {
    name: "drawer-docked",
    caption: "the drawer, docked at 48rem and wider",
    viewport: docked,
    full: false,
  },
  {
    name: "drawer-frameless",
    caption: "the drawer, docked and frameless at 48rem and wider",
    viewport: docked,
    full: false,
    open: frameless,
  },
  {
    name: "drawer-frameless-open",
    caption: "the drawer, frameless and open below 48rem, its frame and heading kept",
    viewport: narrow,
    full: false,
    open: async (page) => {
      await frameless(page);
      await openedByEnter("ltr")(page);
    },
  },
  {
    name: "drawer-closed",
    caption: "the drawer, closed below 48rem",
    viewport: narrow,
    full: false,
  },
  {
    name: "drawer-open",
    caption: "the drawer, open below 48rem",
    viewport: narrow,
    full: false,
    open: openedByEnter("ltr"),
  },
  {
    name: "drawer-open-rtl",
    caption: "the drawer, open below 48rem, right to left",
    viewport: narrow,
    full: false,
    open: openedByEnter("rtl"),
  },
  {
    name: "drawer-modal",
    caption: "the modal drawer, open at 1280px",
    viewport: docked,
    full: false,
    open: modalOpened(),
  },
  {
    name: "drawer-modal-close",
    caption: "the modal drawer, open at 1280px, its Close reached by Tab, its hint shown",
    viewport: docked,
    full: false,
    open: modalOpened(tabToHint),
  },
];

const settingsStates: DescribedState[] = [
  { name: "settings", caption: "the settings", full: true },
  {
    name: "settings-dialog",
    caption: "the Settings dialog, opened by S",
    viewport: docked,
    full: false,
    open: pressed("s", "#settings"),
  },
  {
    name: "settings-dialog-narrow",
    caption: "the Settings dialog at 390px, opened by S",
    viewport: narrow,
    full: false,
    open: pressed("s", "#settings"),
  },
];

const shortcutsStates: DescribedState[] = [
  { name: "shortcuts", caption: "the shortcuts", full: true },
  {
    name: "shortcuts-dialog",
    caption: "the Help dialog, opened by ?, then Tab to its Close, its hint shown",
    viewport: docked,
    full: false,
    open: pressed("?", "#help", tabToHint),
  },
];

const pages: DescribedPage[] = (
  [
    ["status-badge", "the status badge"],
    ["entry", "the entry"],
    ["pagination", "the pagination"],
    ["artifact-viewer", "the artifact viewer"],
    ["chat-thread", "the chat thread"],
    ["composer", "the composer"],
    ["call-decisions", "the call decisions"],
    ["upload-dropzone", "the upload dropzone"],
    ["stage-timeline", "the stage timeline"],
    ["event-log", "the event log"],
    ["search-results", "the search results"],
    ["document-list", "the document list"],
  ] satisfies [name: string, caption: string][]
)
  .map(([name, caption]): DescribedPage => ({
    name,
    caption,
    path: `examples/${name}.html`,
    ...(name in focusedStates ? { states: focusedStates[name] } : {}),
  }))
  .concat(
    {
      name: "drawer",
      caption: "the drawer",
      path: "examples/drawer.html",
      states: drawerStates,
    },
    {
      name: "settings",
      caption: "the settings",
      path: "examples/settings.html",
      states: settingsStates,
    },
    {
      name: "shortcuts",
      caption: "the shortcuts",
      path: "examples/shortcuts.html",
      states: shortcutsStates,
    },
  );

const REGISTRY = `(() => {
  const store = globalThis[Symbol.for("web-foundation.registry")] ?? {};
  return { palette: store.color ?? [], space: store.space ?? [], type: store.type ?? [] };
})()`;

const description: Description = {
  pages,
  facets: [
    { flag: "palette", attribute: "data-palette", default: DEFAULTS.color },
    { flag: "space", attribute: "data-space", default: DEFAULTS.space },
    { flag: "type", attribute: "data-type", default: DEFAULTS.type },
  ],
  all: [
    ...colors.map((palette) => ({ palette })),
    ...spaces.map((space) => ({ space })),
    ...types.map((type) => ({ type })),
  ],
  profiles: (page) => page.evaluate(REGISTRY),
  server: served,
};

export default description;
