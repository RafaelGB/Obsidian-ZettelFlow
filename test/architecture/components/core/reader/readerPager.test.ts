/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import { DomNode } from "../../../../support/dashboardDom";
import { recordAnimations, reducedMotion, type AnimationRecord } from "../../../../support/motionDom";
import { ReaderPager } from "architecture/components/core/reader/readerPager";
import { MOTION } from "architecture/components/core/reader/readerMotion";
import { clearSamples, lastSample, sampleCount } from "architecture/monitoring/measure";
import { TRAVEL_FAINT, TRAVEL_PAGES, pageTravel, scrollTravel, travelDuration } from "architecture/components/core/reader/readerTravel";

/**
 * A stage and a chapter laid out as ten columns. No browser here: the stage's box, the strip's
 * width and where a place is are what the test says, worked out from the custom properties the
 * pager wrote — the way the stylesheet would lay them out.
 */
function chapter(width = 1000, pages = 10) {
    const stage = new DomNode("div") as any;
    const page = stage.createEl("article", { cls: "zettelkasten-flow__reader-page" }) as any;
    const body = page.createDiv({ cls: "zettelkasten-flow__reader-body" });
    const blocks = Array.from({ length: 6 }, (_, i) => body.createEl("p", { text: `Block ${i}` }));
    const size = { width, height: 800 };
    stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: size.width, height: size.height });
    const prop = (name: string) => parseFloat(page.cssProps[name] ?? "0") || 0;
    const stride = () => prop("--zf-page-col") + prop("--zf-page-gap");
    Object.defineProperty(page, "scrollWidth", { get: () => prop("--zf-page-col") + stride() * (pages - 1) });
    page.getBoundingClientRect = () => ({ left: prop("--zf-page-gap") + prop("--zf-strip-x"), top: 0, width: prop("--zf-page-w"), height: 800 });
    /** A place in column `n` of the strip, as it is now. */
    const placeIn = (n: number) => {
        const el = new DomNode("span") as any;
        el.getBoundingClientRect = () => ({ left: page.getBoundingClientRect().left + n * stride() + 3, top: 40, width: 50, height: 20 });
        return el;
    };
    return { stage, page, body, blocks, size, prop, stride, placeIn };
}

describe("the chapter in pages (#753)", () => {
    let rec: AnimationRecord;
    let motion: () => void;
    beforeEach(() => {
        rec = recordAnimations();
        motion = reducedMotion(false);
    });
    afterEach(() => {
        rec.stop();
        motion();
    });

    function paged(width = 1000, layout: "page" | "spread" = "page") {
        const c = chapter(width);
        const pager = new ReaderPager(c.stage, c.page);
        pager.configure(layout, "ltr");
        pager.relayout("start");
        return { ...c, pager };
    }

    it("lays the strip out from custom properties, never an inline style, and times it", () => {
        const { page, pager } = paged();
        for (const name of ["--zf-page-w", "--zf-page-col", "--zf-page-gap", "--zf-page-h", "--zf-strip-x"]) expect(page.cssProps[name]).toBeDefined();
        expect(page.cssProps["--zf-strip-x"]).toBe("0px");
        expect(pager.views).toBe(10);
        expect(lastSample("reader.paginate")).toBeDefined();
    });

    it("slides one page in the reading direction, on translate alone, in 280 ms (FR-12, AC-8)", () => {
        const { page, pager, stride } = paged();
        expect(pager.turn(1)).toBe(true);
        expect(rec.animations).toHaveLength(1);
        expect([...rec.keys()]).toEqual(["translate"]);
        expect(rec.animations[0].options).toMatchObject({ duration: MOTION.page, easing: MOTION.ease });
        expect(parseFloat(page.cssProps["--zf-strip-x"])).toBeCloseTo(-stride(), 1);
        expect(pager.current).toBe(1);
    });

    it("never queues: a second turn ends the first and goes on from where it lands (FR-15)", () => {
        const { pager } = paged();
        pager.turn(1);
        pager.turn(1);
        expect(rec.animations).toHaveLength(2);
        expect(rec.animations[0].playState).toBe("finished");
        expect(pager.current).toBe(2);
    });

    it("turns at once under reduced motion, to the same page (FR-16)", () => {
        motion();
        motion = reducedMotion(true);
        const { pager, page, stride } = paged();
        pager.turn(1);
        pager.turn(1);
        expect(rec.animations).toHaveLength(0);
        expect(pager.current).toBe(2);
        expect(parseFloat(page.cssProps["--zf-strip-x"])).toBeCloseTo(-2 * stride(), 1);
    });

    it("says false at the chapter's ends, for the view to turn the chapter", () => {
        const { pager } = paged();
        expect(pager.turn(-1)).toBe(false);
        pager.goTo(9);
        expect(pager.atEnd()).toBe(true);
        expect(pager.turn(1)).toBe(false);
    });

    it("moves by two pages in a spread that fits, and by one where it does not (FR-3)", () => {
        const wide = paged(1600, "spread");
        expect(wide.pager.perView).toBe(2);
        expect(wide.pager.views).toBe(5);
        wide.pager.turn(1);
        expect(parseFloat(wide.page.cssProps["--zf-strip-x"])).toBeCloseTo(-2 * wide.stride(), 1);
        const narrow = paged(800, "spread");
        expect(narrow.pager.perView).toBe(1);
    });

    it("lands on the page that holds a place after a change of size, and never empties the page (FR-6, FR-17)", () => {
        const { pager, page, placeIn, size } = paged();
        const empty = jest.spyOn(page, "empty");
        const anchor = placeIn(6);
        size.width = 760;
        pager.relayout({ anchor });
        expect(pager.current).toBe(6);
        pager.relayout({ anchor: placeIn(3) });
        expect(pager.current).toBe(3);
        expect(empty).not.toHaveBeenCalled();
    });

    it("fills the hairline page by page (FR-7)", () => {
        const { pager } = paged();
        expect(pager.fraction()).toBe(0);
        pager.goTo(3);
        expect(pager.fraction()).toBeCloseTo(3 / 9, 5);
        pager.goToShare(1);
        expect(pager.current).toBe(9);
    });

    it("lands a share, the last page, or reveals a place", () => {
        const { pager, placeIn } = paged();
        pager.relayout({ share: 0.5 });
        expect(pager.current).toBe(5);
        pager.relayout("end");
        expect(pager.current).toBe(9);
        pager.reveal(placeIn(2));
        expect(pager.current).toBe(2);
    });

    it("keeps its page while its tab is hidden behind another note, and after it comes back (#910)", () => {
        const g = globalThis as any;
        const fired: ((entries: unknown[]) => void)[] = [];
        g.ResizeObserver = class {
            constructor(cb: (entries: unknown[]) => void) {
                fired.push(cb);
            }
            observe(): void {}
            disconnect(): void {}
        };
        try {
            const { pager, page, size } = paged();
            pager.goTo(6);
            const strip = page.cssProps["--zf-strip-x"];
            const resize = (width: number, height: number) => {
                size.width = width;
                size.height = height;
                fired.forEach((cb) => cb([{ contentRect: { width, height } }]));
            };
            resize(0, 0);
            expect(pager.current).toBe(6);
            expect(page.cssProps["--zf-strip-x"]).toBe(strip);
            resize(1000, 800);
            expect(pager.current).toBe(6);
            expect(page.cssProps["--zf-strip-x"]).toBe(strip);
        } finally {
            delete g.ResizeObserver;
        }
    });

    it("does nothing at all in Scroll", () => {
        const c = chapter();
        const pager = new ReaderPager(c.stage, c.page);
        pager.configure("scroll", "ltr");
        pager.relayout("start");
        expect(pager.paged).toBe(false);
        expect(pager.turn(1)).toBe(false);
        expect(c.page.cssProps["--zf-page-col"]).toBeUndefined();
    });
});

describe("with a finger, the page is in your hand (#753 FR-13, FR-16)", () => {
    let rec: AnimationRecord;
    let motion: () => void;
    beforeEach(() => {
        rec = recordAnimations();
        motion = reducedMotion(false);
    });
    afterEach(() => {
        rec.stop();
        motion();
    });

    function paged() {
        const c = chapter();
        const pager = new ReaderPager(c.stage, c.page);
        pager.configure("page", "ltr");
        pager.relayout("start");
        pager.goTo(4);
        return { ...c, pager, base: parseFloat(c.page.cssProps["--zf-strip-x"]) };
    }

    it("follows the finger 1:1 with no animation", () => {
        const { pager, page, base } = paged();
        pager.drag(-120);
        expect(parseFloat(page.cssProps["--zf-strip-x"])).toBeCloseTo(base - 120, 1);
        expect(rec.animations).toHaveLength(0);
    });

    it("turns past a third, on translate, and springs back short of it in the shared beat", () => {
        const { pager, page, base, stride } = paged();
        pager.drag(-400);
        expect(pager.release(0)).toBe("complete");
        expect(pager.current).toBe(5);
        expect(parseFloat(page.cssProps["--zf-strip-x"])).toBeCloseTo(base - stride(), 1);
        expect([...rec.keys()]).toEqual(["translate"]);
        rec.animations.splice(0);
        pager.drag(-60);
        expect(pager.release(0)).toBe("spring");
        expect(pager.current).toBe(5);
        expect(rec.animations[0].options.duration).toBe(MOTION.base);
        expect([...rec.keys()]).toEqual(["translate"]);
    });

    it("rubber-bands where there is no page that way", () => {
        const { pager, page } = paged();
        pager.goTo(0);
        pager.drag(90);
        expect(parseFloat(page.cssProps["--zf-strip-x"])).toBeCloseTo(30, 1);
        expect(pager.release(0)).toBe("spring");
        expect(pager.current).toBe(0);
    });

    it("still follows the finger under reduced motion, and lands at once", () => {
        motion();
        motion = reducedMotion(true);
        const { pager, page, base } = paged();
        pager.drag(-50);
        expect(parseFloat(page.cssProps["--zf-strip-x"])).toBeCloseTo(base - 50, 1);
        pager.drag(-500);
        pager.release(0);
        expect(rec.animations).toHaveLength(0);
        expect(pager.current).toBe(5);
    });

    it("always springs back from a gesture the system took", () => {
        const { pager } = paged();
        pager.drag(-500);
        expect(pager.release(0, "spring")).toBe("spring");
        expect(pager.current).toBe(4);
    });

    it("times a turn the finger completes, and not one that springs back (#825 B2)", () => {
        const { pager } = paged();
        const before = sampleCount("reader.page.turn");
        pager.drag(-400);
        pager.release(0);
        expect(sampleCount("reader.page.turn")).toBe(before + 1);
        pager.drag(-60);
        pager.release(0);
        expect(sampleCount("reader.page.turn")).toBe(before + 1);
    });
});

describe("a page turn lays nothing out (#825 B2, AC-2)", () => {
    let rec: AnimationRecord;
    beforeEach(() => {
        rec = recordAnimations();
        clearSamples();
    });
    afterEach(() => rec.stop());

    it("times each turn, and reads the strip's width zero times over fifty of them", () => {
        const c = chapter();
        let widthReads = 0;
        // The fake strip's width, read through a page that counts each read.
        const width = Object.getOwnPropertyDescriptor(c.page, "scrollWidth")!.get!;
        const counted = Object.create(c.page, {
            scrollWidth: {
                get: () => {
                    widthReads++;
                    return width.call(c.page);
                },
            },
        });
        c.page = counted;
        const pager = new ReaderPager(c.stage, c.page);
        pager.configure("page", "ltr");
        pager.relayout("start");
        const paginated = sampleCount("reader.paginate");
        widthReads = 0;
        for (let i = 0; i < 50; i++) pager.turn(i % 18 < 9 ? 1 : -1);
        expect(sampleCount("reader.page.turn")).toBe(50);
        expect(sampleCount("reader.paginate")).toBe(paginated);
        expect(widthReads).toBe(0);
        expect(lastSample("reader.page.turn")?.scale).toBeUndefined();
    });
});

describe("going to a place travels, never cuts (#761 FR-15, §XVI)", () => {
    let rec: AnimationRecord;
    let motion: () => void;
    beforeEach(() => {
        rec = recordAnimations();
        motion = reducedMotion(false);
    });
    afterEach(() => {
        rec.stop();
        motion();
    });

    function paged() {
        const c = chapter(1000, 30);
        const pager = new ReaderPager(c.stage, c.page);
        pager.configure("page", "ltr");
        pager.relayout("start");
        return { ...c, pager };
    }

    it("plans a travel in proportion to the distance, capped, and compresses a far one", () => {
        expect(pageTravel(2, 4)).toMatchObject({ from: 2, steps: 2, compressed: false });
        expect(pageTravel(0, 20)).toMatchObject({ from: 20 - TRAVEL_PAGES, steps: TRAVEL_PAGES, compressed: true, duration: MOTION.shotPush });
        expect(pageTravel(20, 0).from).toBe(TRAVEL_PAGES);
        expect(travelDuration(1)).toBe(MOTION.page);
        expect(travelDuration(3)).toBeGreaterThan(travelDuration(2));
        expect(travelDuration(40)).toBe(MOTION.shotPush);
        expect(scrollTravel(-450, 700)).toMatchObject({ from: -450, compressed: false });
        expect(scrollTravel(5000, 700)).toMatchObject({ from: 1400, compressed: true });
    });

    it("slides the strip to a near page from where it is, on translate, and says how long it takes", () => {
        const { pager, page, stride } = paged();
        const ms = pager.travelTo(2);
        expect(pager.current).toBe(2);
        expect(ms).toBe(travelDuration(2));
        expect(rec.animations).toHaveLength(1);
        expect(rec.animations[0].keyframes).toEqual([{ translate: "0px 0" }, { translate: `${-2 * stride()}px 0` }]);
        expect(rec.animations[0].options).toMatchObject({ duration: ms, easing: MOTION.ease });
        expect(parseFloat(page.cssProps["--zf-strip-x"])).toBeCloseTo(-2 * stride(), 1);
    });

    it("reaches a far page by its last few, faint at first: speed, not dozens of pages", () => {
        const { pager, stride } = paged();
        pager.travelTo(25);
        const [frameFrom, frameTo] = rec.animations[0].keyframes as Record<string, unknown>[];
        expect(parseFloat(String(frameFrom.translate))).toBeCloseTo(-(25 - TRAVEL_PAGES) * stride(), 0);
        expect(frameFrom.opacity).toBe(TRAVEL_FAINT);
        expect(frameTo).toMatchObject({ opacity: 1 });
        expect(rec.animations[0].options.duration).toBe(MOTION.shotPush);
    });

    it("reveals a place with travel, and is instant under reduced motion", () => {
        const { pager, placeIn } = paged();
        expect(pager.reveal(placeIn(4), true)).toBeGreaterThan(0);
        expect(pager.current).toBe(4);
        motion();
        motion = reducedMotion(true);
        rec.animations.length = 0;
        expect(pager.travelTo(9)).toBe(0);
        expect(pager.current).toBe(9);
        expect(rec.animations).toHaveLength(0);
    });

    it("in Scroll, glides the column there: the scroll set at once, the page carried from where it was", () => {
        const c = chapter();
        c.stage.clientHeight = 700;
        const pager = new ReaderPager(c.stage, c.page);
        pager.configure("scroll", "ltr");
        c.stage.scrollTop = 1000;
        const ms = pager.glideTo(400);
        expect(c.stage.scrollTop).toBe(400);
        expect(rec.animations[0].keyframes).toEqual([{ translate: "0px -600px" }, { translate: "0px 0px" }]);
        expect(rec.animations[0].options.duration).toBe(ms);
        // Far: capped at two screens, faint at first.
        pager.glideTo(9000);
        expect(rec.animations[1].keyframes[0]).toEqual({ translate: "0px 1400px", opacity: TRAVEL_FAINT });
        expect(pager.glideTo(9000)).toBe(0);
    });
});

describe("the strip's place is the page's alone (#826 review)", () => {
    it("moves the page by its own property, and gives the ink layer the place it always had", () => {
        const c = chapter();
        const ink = c.page.createDiv({ cls: "zettelkasten-flow__reader-ink-layer" });
        const pager = new ReaderPager(c.stage, c.page);
        pager.configure("page", "ltr");
        pager.relayout("start");
        pager.turn(1);
        expect(c.page.cssProps["--zf-strip-x"]).toBeDefined();
        expect(c.page.cssProps["--zf-page-x"]).toBeUndefined();
        expect(ink.cssProps["--zf-page-x"]).toBe(c.page.cssProps["--zf-strip-x"]);
    });
});
