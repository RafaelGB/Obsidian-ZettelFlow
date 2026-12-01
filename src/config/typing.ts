import { Action } from "architecture/api";
import type { ScriptRun } from "application/scripts/scriptRunLog";
import type { ScriptErrorPolicy } from "application/scripts/errorPolicy";
import { DEFAULT_RETENTION_DAYS } from "application/scripts/scriptRunLog";
import { StepSettings } from "zettelkasten";
import {
    DEFAULT_STATE_PROPERTY,
    DEFAULT_CREATED_PROPERTY,
    DEFAULT_LAST_REVIEWED_PROPERTY,
} from "architecture/knowledge/lifecycle/states";
import { DEFAULT_RETURN_INTERVAL_DAYS } from "architecture/knowledge/review/dueClaims";
import type { AiSettings } from "architecture/ai";
import type { Snapshot } from "architecture/knowledge/timeline/recordSnapshot";
import type { Judgement } from "architecture/knowledge/judgement";
import type { ScopeRules } from "architecture/knowledge/scope/scopeRules";
import type { Move } from "application/thinking/move";
import type { InstalledSystem } from "application/community/installRecord";
import type { LearnProgress } from "application/community/learn/learnProgress";

/**
 * A saved "ask your graph" query (#323 G4). `query` is the identity (the predicate text); `name`
 * is an optional human label; `pinned` surfaces it on Home as a live "N notes match …" card.
 */
export interface SavedGraphQuery {
    query: string;
    name?: string;
    pinned?: boolean;
}

export type PropertyHookSettings = {
    /** Script to execute when the property changes */
    script: string;
    /** Whether the hook is active (#327 S3). Undefined = enabled (back-compat). */
    enabled?: boolean;
    /** Optional human-readable label shown in the settings list (#327 S3). */
    description?: string;
    /** Optional `zf` condition; the hook runs only when it holds (#327 S4). Blank = always. */
    condition?: string;
    /**
     * What a failure should do (#445). A hook has one script and nothing after it, so *skip* and
     * *stop* both mean "apply none of its changes"; *silent* means "do not interrupt me".
     * Absent = notify, which is what hooks have always done.
     */
    onError?: ScriptErrorPolicy;
};
/**
 * Main settings interface for the ZettelFlow plugin.
 */
export interface ZettelFlowSettings {
    /** Versioned, sensitive local inquiry checkpoint. Unknown/corrupt data is retained for recovery. */
    inquiry?: unknown;
    /**
     * Versioned, sensitive local note-builder drafts (#410) — an unfinished walk, so closing the
     * modal does not destroy it. Unknown or corrupt data is retained, never deleted.
     */
    wizardDrafts?: unknown;
    /** Whether the wizard keeps drafts at all (#410). Undefined reads as on. */
    wizardDraftsEnabled?: boolean;
    /**
     * **Deliberate friction in the note builder** (#411): ask for your own reading before the
     * connection suggestions appear. Unlike Cultivate's `cultivateFriction` this is **off** by
     * default — note creation is high-frequency, and the manifesto is explicit that friction is not
     * a tax on every click.
     */
    builderFriction?: boolean;
    /**
     * How dense the note-builder wizard renders (#409). Undefined reads as "comfortable", so an
     * install predating the setting keeps today's spacing.
     */
    wizardDensity?: "comfortable" | "compact";
    /** Logging level, including `off` — which is what the retired enable toggle meant (#439). */
    logLevel: string;
    /** Unique-title prefix pattern (e.g. "YYYYMMDDHHmmss"); **empty means no prefix** (#439). */
    uniquePrefix: string;
    /**
     * **Colour canvas nodes by phase** (#429): choosing a step's phase paints its node in that
     * phase's colour without asking. OFF by default — a canvas someone already coloured is theirs,
     * so the editor offers the colour as a one-click suggestion instead. Clearing a phase never
     * clears a colour: removing meaning must not repaint a canvas.
     */
    colourNodesByPhase?: boolean;
    /** Identifier for the ribbon canvas */
    ribbonCanvas: string;
    /** Identifier for the editor canvas */
    editorCanvas: string;
    /**
     * The canvas a note crystallized in Think is built by (#712). Empty: crystallizing writes the
     * note at the vault root, exactly as before the role existed.
     */
    crystallizeCanvas: string;
    /** Path to the folder containing JavaScript libraries */
    jsLibraryFolderPath: string;
    /** Path to the folder where flows are stored */
    foldersFlowsPath: string;
    /**
     * Home of the **event flows** (#436): the canvases whose root carries a trigger. Separate from
     * {@link foldersFlowsPath} because a canvas cannot be both the automation of a folder (by its
     * filename) and a flow that reacts to an event — which is exactly what sharing one folder made
     * it. The two may be neither equal nor nested (`validateFlowFolders`).
     */
    eventFlowsPath: string;
    /**
     * What is left out of the thinking system (#713): closed folder / tag / property rules, and the
     * exceptions that keep a note in anyway. Undefined until the migration has run once.
     */
    knowledgeScope?: ScopeRules;
    /**
     * Which Cultivate moves a thinking session includes (#318 S1) — a subset of
     * connect/challenge/question/advance/source. Undefined = all (the default recipe).
     */
    cultivateMoves?: string[];
    /**
     * **Deliberate friction** (#338, epic #335): connect / challenge / source ask for your own reading
     * before revealing theirs. ON by default — the manifesto describes this as what the product does,
     * not as an option. Undefined reads as on, so an install predating the setting still gets it.
     */
    cultivateFriction?: boolean;
    /**
     * Which lifecycle stage the Cultivate review is restricted to (#589) — a `LifecycleState` name, or
     * `"any"` (the default) for every stage. Persisted so the choice survives a sitting (§XIII); the
     * selector on the surface writes it. Undefined reads as `"any"`.
     */
    cultivateStage?: string;
    /** How This note shows the neighbourhood: the ego graph or the list (#643). */
    noteNeighbourhoodView?: "graph" | "list";
    /**
     * How the Reader sets its type (#668): font, size and reading theme. Authored from the reader's
     * own *Type* panel — the place you are when you want to change it (§XIII).
     */
    readerPrefs?: {
        font: "sans" | "serif";
        size: "small" | "medium" | "large";
        theme: "auto" | "light" | "sepia" | "dark";
        focus?: boolean;
        timeLeft?: boolean;
        /** Scroll, Page or Spread (#753). */
        layout?: "scroll" | "page" | "spread";
        /** The type you can tune (#757): line spacing, width, margins, justified. */
        spacing?: "tight" | "normal" | "airy";
        width?: "narrow" | "medium" | "wide";
        margins?: "small" | "medium" | "large";
        justify?: boolean;
        /** *Pause at chapter ends* (#755): on unless you turn it off. */
        chapterPause?: boolean;
    };
    /**
     * Where each recent reading was left (#669): a kind and the note it started from, or a picked
     * set's fingerprint → the chapter, how many there were, when. Places only — never what you read.
     */
    readerResume?: Record<string, { chapter: number; total: number; at: number }>;
    /**
     * Each reading's layers (#758, epic #742): the layer new marks go to and the layers hidden, by the
     * source's path (or the note a reading began from). Authored from the Reader's *Layers* panel
     * (§XIII); the defaults — reading, all shown — are never kept. Read through `normalizeLayerPrefs()`.
     */
    readerLayers?: Record<string, { target?: "reading" | "reflection" | "research"; hidden?: ("reading" | "reflection" | "research")[] }>;
    /**
     * How a book opens from the Library and how a chapter turns (#732, epic #729) — the settings'
     * *Reading* section. Read through `readingMotion()`, which mends anything unknown.
     */
    readingMotion?: { open: "shot" | "instant"; chapter: "leaf" | "flow" | "stack" };
    /**
     * The citation form *Cite* shows first (#768, epic #742): the one you chose last, in the panel
     * itself (§XIII). Read through `citeFormOf()`, Markdown when unknown.
     */
    citeForm?: "markdown" | "inline" | "key" | "bibtex" | "csl";
    /**
     * The name a shared copy's comments are signed with (#842 FR-6): typed in the sheet itself and
     * remembered from it (§XIII) — never a settings row. Empty signs nothing.
     */
    shareAuthor?: string;
    /** Whether a shared copy carries your pen (#843): remembered from the sheet, on until you turn it off. */
    sharePen?: boolean;
    /**
     * Look up and Translate (#766, epic #741) — the settings' *Reading* section: the folder your
     * StarDict dictionaries are in (never written), the languages set for a dictionary that declares
     * none (by its path without extension), and the language *Translate* translates into (`""` is
     * Obsidian's). Read through `dictionarySettings()`, which fills anything missing.
     */
    dictionaries?: { folder: string; languages: Record<string, { from: string; to?: string }>; translateInto: string };
    /**
     * Where a book's note is created (#743, epic #742): the first time you say something about a
     * book in the Library. Changing it moves nothing — a book's note is found by its link to the book.
     */
    bookNotesFolder?: string;
    /**
     * Where articles come from (#744, epic #742): the notes in this folder whose `source` is a web
     * address are on the Library's shelf as articles. Web Clipper's own `Clippings` until you choose;
     * empty turns articles off.
     */
    articlesFolder?: string;
    /**
     * How the Library shows its books (#819, epic #818): covers, or spines on the shelf. The bar's
     * Covers | Spines switch and Settings → Reading are this one value.
     */
    libraryBookView?: "covers" | "spines";
    /**
     * The shelves you made in the Library (#821, epic #818), by name — an empty one too. A book is put
     * on one through its note's `collections`; this only remembers the shelves themselves. Read through
     * `normalizeShelfNames()`.
     */
    libraryShelves?: string[];
    /**
     * The Library's archive (#865): the folder what you put away is moved into — its own, never one of
     * the Library's other folders, nor inside or around one. `Library archive` until you choose. What
     * lies in it is archived, whether moving is on or off. Read through `archiveFolderOf()`.
     */
    libraryArchiveFolder?: string;
    /**
     * Whether archiving also moves the file into the archive folder (#909); off, it is only marked
     * `archived: true` where it is. Unset reads as on — off when the folder was emptied. Read through
     * `archiveMoves()`.
     */
    libraryArchiveMove?: boolean;
    /**
     * Where each archived thing came from and when it was put away (#865 FR-10), by its path in the
     * archive. Mechanical, written only by archiving, returning and their undo. Read through
     * `normalizeArchiveRecords()`.
     */
    libraryArchive?: Record<string, { from: string; at: number }>;
    /**
     * Readings you saved at the end of a path (#672): a name, how they were chosen, the note they
     * started from and their chapters in order. Reopened from the chooser and Home — never a note.
     */
    readerSaved?: { id: string; name: string; kind: string; seed: string; paths: string[]; at: number }[];
    /**
     * What the Library knows about each PDF and EPUB in the vault (#680): the title, author and
     * page count the file declares, whether a PDF is only images, and where you are in it — with
     * the size and time of the file it was read from. Never what you read: that is Think's.
     */
    library?: Record<
        string,
        { size: number; mtime: number; title?: string; author?: string; chapters?: number; imageOnly?: boolean; chapter?: number; at?: number; done?: boolean }
    >;
    /**
     * **Think before you look** in Explore (#576, epic #574): write what you currently think, and
     * the results stay hidden until you have. OFF by default and *remembered* — §XII sanctions
     * deliberate friction where judgement is at stake and forbids it as a generic confirmation, so
     * it is a stance you take once, never a dialog in front of every search.
     */
    exploreThinkFirst?: boolean;
    /**
     * Saved "ask your graph" queries (#318 S3; enriched #323 G4). A useful query can be named,
     * reordered and pinned to Home. Persisted as {@link SavedGraphQuery} objects; a bare string is
     * the legacy shape and is migrated transparently on read (`normalizeSavedQueries`).
     */
    savedGraphQueries?: (string | SavedGraphQuery)[];
    /**
     * Names you gave the graph's regions (#697), by the region's hub path. A region is named after its
     * best connected note until you rename it; an empty name gives that back. Never written to a note.
     */
    graphRegionNames?: Record<string, string>;
    /** Installed templates divided into steps and actions */
    installedTemplates: InstalledTemplates;
    /**
     * The systems installed from the gallery (#799 FR-14): a mechanical fact per install — what was
     * written, where, with which role, and a content hash per file so a later take-back can tell an
     * untouched file from one you changed. Optional, so loading never marks `data.json` dirty for it.
     */
    installedSystems?: InstalledSystem[];

    /**
     * What you have learned in Community's Learn room (#802 FR-12): the tutorials marked done and the
     * one opened last. Mechanical, per vault, so it follows the vault to your other devices. Optional,
     * so loading never marks `data.json` dirty for it.
     */
    learnProgress?: LearnProgress;

    /** Community-specific settings. The gallery is fully static (GitHub-backed) — no backend. */
    communitySettings: {
        /** Folder where Markdown templates are stored */
        markdownTemplateFolder: string;
        /**
         * Optional default clipboard template,
         * can be either a step or an action.
         */
        clipboardTemplate?: CommunityStepSettings | CommunityAction;
    };
    hooks: {
        /** Global hooks that will be executed on property changes on current file */
        properties: Record<string, PropertyHookSettings>;

        /** Folder path with the potential Flows to be executed by the hooks */
        folderFlowPath: string;

    }

    /** Note lifecycle (#146): configurable frontmatter property names (no lock-in). */
    lifecycle: {
        /** Property carrying the lifecycle state token (default "state"). */
        stateProperty: string;
        /** Property carrying the capture timestamp (default "created"). */
        createdProperty: string;
        /** Property carrying the last-reviewed timestamp (default "last-reviewed"). */
        lastReviewedProperty: string;
    };

    /** Semantic relations (#147). */
    relations: {
        /**
         * Parse inline `key:: [[X]]` relations by reading note bodies (a deferred pass). When
         * unset, defaults to on for desktop and off for mobile (resolved at runtime).
         */
        parseInlineRelations?: boolean;
    };

    /**
     * The **script run log** (#444): every run a scripting surface performed, newest first, kept
     * for `retentionDays` (7 by default, up to 30). Facts only — paths, names and the keys a
     * script was handed, never a note's content.
     */
    scriptLog?: {
        runs: ScriptRun[];
        retentionDays: number;
    };

    /**
     * The **Thought Lab** (#466): where thinking lives before it has to be knowledge. Excluded
     * from the knowledge model by the same scope that already hides ZettelFlow's own folders, so
     * a thought is never an orphan, never debt, and never appears in Health.
     */
    thoughtLabPath?: string;

    /**
     * Optional, provider-agnostic AI (#156). OFF by default: while `enabled` is false no AI action
     * ever reaches the network. Bring-your-own OpenAI-compatible endpoint + key + model.
     */
    ai: AiSettings;

    /**
     * Development-event journal (#162), the data source for the thinking heatmap. ON by default:
     * privacy-benign — a capped per-day count map only (no note paths, no content, no network).
     */
    journal: {
        enabled: boolean;
        /** `YYYY-MM-DD` → development-event count, pruned to the last ~year. */
        counts: Record<string, number>;
    };

    /**
     * How long before a claim comes back (#563, epic #558).
     *
     * A duration **you** choose, in days, bounded by `RETURN_INTERVAL_MIN_DAYS` and
     * `RETURN_INTERVAL_MAX_DAYS`. The system never tunes it and it does not adapt to your answers:
     * this is a return, not a repetition algorithm.
     */
    returnIntervalDays: number;

    /**
     * Conceptual evolution timeline (#168). **OFF by default (opt-in)** — unlike the journal's
     * path-free counts, this stores per-note lifecycle `state` + claim texts + timestamps, so it is
     * consent-first: strictly **local** (never networked), **bounded** (per-note and total-notes
     * caps), pruned on note delete/rename, and cleared when the user turns it off.
     */
    timeline: {
        enabled: boolean;
        /** Vault path → the note's conceptual snapshots, oldest→newest. */
        snapshots: Record<string, Snapshot[]>;
    };

    /**
     * The **judgement record** (#336, epic #335) — the data behind *cognitive agency*. ON by default:
     * unlike the timeline it stores **no content**, only locale-free descriptors (a note path, a short
     * subject id, an origin and a verdict), strictly local, bounded and never networked. Off would ship
     * the whole chapter dead, since #337/#338/#339 have nothing to read without it.
     */
    judgements: {
        enabled: boolean;
        /** The bounded chronological log, oldest→newest. */
        log: Judgement[];
    };

    /**
     * The **move record** (#491, epic #489) — what you *did*, beside what you decided.
     *
     * The judgement log stores verdicts; this stores operations: you challenged this, branched
     * that, set the other aside. Same discipline — locale-free descriptors only, never a note
     * body — with one difference worth knowing: it is bounded **per subject**, not by clock, so
     * an idea keeps its own genealogy however long ago you had it.
     */
    moves: {
        /** The bounded chronological log, oldest→newest. */
        log: Move[];
    };

    /**
     * Knowledge Patterns (#170/#200). When `rerunOnIndex` is on, a note created from a pattern with
     * on-creation actions has that pattern re-run once **after** the vault indexes the note, so graph
     * results (related, contradictions, maturity …) fill in on the first pass. ON by default: offline,
     * writes only the pattern's own declared keys, and a one-click toggle for anyone who objects to a
     * second write to a just-created note.
     */
    patterns: {
        rerunOnIndex: boolean;
    };

    /** True once the first-launch welcome notice has been shown. */
    hasSeenWelcome: boolean;
    /** When true, new notes are created in the active file's folder instead of the step's targetFolder. */
    createInCurrentFolder: boolean;
    /** When true, ZettelFlow Home opens automatically on launch (the "open ZettelFlow, not Obsidian" front door, #246 A2). */
    openHomeOnStartup: boolean;
    /**
     * Whether the settings tab shows its Advanced section (#660). UI state, not behaviour: it used
     * to live on the tab and reset on every visit.
     */
    showAdvancedSettings?: boolean;
}



/**
 * Base properties for community templates.
 */
export type CommunityTemplateOptions = {
    /** Unique identifier for the template */
    id: string;
    /** Template title */
    title: string;
    /** Brief description of the template */
    description: string;
    /** Author of the template */
    author: string;
    /** Type of the template: either "step" or "action" */
    template_type: "step" | "action";
};

/**
 * Options for static templates, including Markdown templates.
 */
export type StaticTemplateOptions = {
    /** Unique identifier for the template */
    id: string;
    /** Reference or path to the template */
    ref: string;
    /** Template title */
    title: string;
    /** Brief description of the template */
    description: string;
    /** Author of the template */
    author: string;
    /**
     * Type of the template: a "step"/"action"/"markdown" fragment, or a "system" — a `.zftemplate`
     * bundle installed as a canvas + steps in one click (#214).
     */
    template_type: "step" | "action" | "markdown" | "system";
    /** For systems: how much a newcomer takes on — shown as a badge in the gallery. */
    difficulty?: SystemDifficulty;
    /** For systems (#799 FR-3): one line, per language. Absent → the description's first sentence. */
    summary?: { en?: string; es?: string };
    /** For systems (#799): the steps its canvas draws, and how many of them branch. CI checks both. */
    steps?: number;
    branches?: number;
};

/** A system's onboarding difficulty (shown as a gallery badge). */
export type SystemDifficulty = "easy" | "medium" | "hard";

/**
 * Combines StepSettings with community template options.
 */
export type CommunityStepSettings = StepSettings & CommunityTemplateOptions;

/**
 * Combines Action with community template options.
 */
export type CommunityAction = Action & CommunityTemplateOptions;

/**
 * Structure to store installed templates, divided into steps and actions.
 */
export type InstalledTemplates = {
    /** A record mapping step template IDs to their settings */
    steps: Record<string, CommunityStepSettings>;
    /** A record mapping action template IDs to their settings */
    actions: Record<string, CommunityAction>;
};

/**
 * Default settings for ZettelFlow.
 */
export const DEFAULT_SETTINGS: Partial<ZettelFlowSettings> = {
    logLevel: "off", // No logging until someone asks for it (#439).
    uniquePrefix: "", // No prefix until someone writes a pattern (#439).
    colourNodesByPhase: false, // A canvas you already coloured is yours (#429).
    ribbonCanvas: "", // No ribbon canvas configured until the user picks one.
    editorCanvas: "", // No editor canvas configured until the user picks one.
    crystallizeCanvas: "", // No crystallize flow: Think writes the note at the root (#712).
    jsLibraryFolderPath: "", // No JS library folder configured by default.
    foldersFlowsPath: "_ZettelFlow/folders", // Default folder for storing flows.
    eventFlowsPath: "_ZettelFlow/events", // Home of the flows that react to vault events (#436).
    scriptLog: { runs: [], retentionDays: DEFAULT_RETENTION_DAYS }, // The script run log (#444).
    thoughtLabPath: "_ZettelFlow/lab", // Where thinking lives before it is knowledge (#466).
    installedTemplates: {
        steps: {},   // No step templates are installed by default.
        actions: {}  // No action templates are installed by default.
    },
    communitySettings: {
        markdownTemplateFolder: "_ZettelFlowMdTemplates", // Default folder for Markdown templates.
    },
    hooks: {
        properties: {}, // No global hooks are defined by default.
        folderFlowPath: "_ZettelFlow/hooks" // Default folder for flow scripts.
    },
    lifecycle: {
        stateProperty: DEFAULT_STATE_PROPERTY,
        createdProperty: DEFAULT_CREATED_PROPERTY,
        lastReviewedProperty: DEFAULT_LAST_REVIEWED_PROPERTY,
    },
    cultivateFriction: true, // Ask before revealing (#338); the pause is where the thinking happens.
    cultivateStage: "any", // Cultivate every stage until you pick one (#589); embryonic-first within it.
    noteNeighbourhoodView: "graph", // the picture first; the list is one click away (#643).
    readerPrefs: { font: "sans", size: "medium", theme: "auto" }, // the theme's own type, until you pick (#668).
    readerResume: {}, // nothing to resume until you stop part-way through a reading (#669).
    readingMotion: { open: "shot", chapter: "leaf" }, // one continuous shot, a leaf that turns (#732).
    dictionaries: { folder: "Dictionaries", languages: {}, translateInto: "" }, // nothing found until you add one (#766).
    bookNotesFolder: "Library", // a book's note lands here, made only with the first one (#743).
    articlesFolder: "Clippings", // Web Clipper's own folder: its clippings are articles on the shelf (#744).
    libraryArchiveFolder: "Library archive", // the archive is on: put away, never lost (#865).
    readerSaved: [], // nothing saved until you save a path at its end (#672).
    library: {}, // nothing known until a source is on the shelf (#680).
    exploreThinkFirst: false, // Off until you ask for it (#576): the pause is offered, never imposed.
    returnIntervalDays: DEFAULT_RETURN_INTERVAL_DAYS, // How long before a claim comes back (#563).
    relations: {}, // parseInlineRelations resolved at runtime: on desktop, off mobile.
    ai: { enabled: false, endpoint: "", apiKey: "", model: "" }, // AI is opt-in, off by default (#156).
    journal: { enabled: true, counts: {} }, // Development-event journal on by default (#162).
    timeline: { enabled: false, snapshots: {} }, // Conceptual evolution timeline opt-in (#168, stores note content).
    judgements: { enabled: true, log: [] }, // Judgement record on by default (#336); descriptors only, no content.
    moves: { log: [] }, // The move record (#491): what you did, descriptors only, no content.
    patterns: { rerunOnIndex: true }, // Post-index pattern re-run on by default (#200); offline, own keys only.
    hasSeenWelcome: false,
    createInCurrentFolder: false,
    openHomeOnStartup: false, // Off by default; first-run onboarding turns it on for new users (#246 A2).
    showAdvancedSettings: false, // The settings tab's Advanced section starts folded (#660).
};
