import { TFile, TFolder } from "obsidian";
import { log, ObsidianApi } from "architecture";
import { FileService } from "architecture/plugin/services/FileService";
import { FrontmatterService } from "architecture/plugin/services/FrontmatterService";
import { currentWriteBatch, withWriteBatch } from "architecture/plugin/writes/recordVaultWrite";
import { BOOK_LINK_KEY } from "application/library/bookNote";
import { ARCHIVE_DEFAULT, archiveTarget, bookLinkResolver, isArchived, normalizeArchiveRecords, relinkBook, returnTarget, type ArchiveRecord, type ArchiveRecords } from "application/library/archive";
import type { ShelfItem } from "application/library/shelf";

/**
 * **The archive, written** (#865) — every archive, return and move of the archive is **one recorded
 * batch**, taken back by one Undo. Archiving marks it `archived: true` (#909) — on its book's note,
 * made when it has none, or an article's own frontmatter — and moves the file only when there is a
 * folder to move it to. The file is moved through `FileService.moveFile`, never changed;
 * a book's note is touched only when its `book` link no longer finds the book (FR-24), through
 * `FrontmatterService`, in the same batch. Where each thing came from is plugin data, written after
 * the move — a failed move remembers nothing.
 */

/** The vault, as the archive needs it — injectable so a test can watch it without one. */
export interface ArchivePort {
    file(path: string): TFile | null;
    folderExists(path: string): boolean;
    exists(path: string): boolean;
    createFolder(path: string): Promise<void>;
    move(file: TFile, to: string): Promise<void>;
    /** Make the note at `note` link to the book at `to`, when its link no longer finds it. */
    relink(note: string, to: string): Promise<void>;
    /** Write `archived: true` for an item, or take it away (#909): its note, made when it has none. */
    mark(item: ShelfItem, archived: boolean): Promise<void>;
}

/** The archive's moves, as the vault makes them; marking needs the Library's own writer, so it is added by it. */
export type MovePort = Omit<ArchivePort, "mark">;

export const realArchivePort: MovePort = {
    file: (path) => {
        const file = ObsidianApi.vault().getAbstractFileByPath(path);
        return file instanceof TFile ? file : null;
    },
    folderExists: (path) => ObsidianApi.vault().getAbstractFileByPath(path) instanceof TFolder,
    exists: (path) => ObsidianApi.vault().getAbstractFileByPath(path) !== null,
    createFolder: async (path) => {
        await ObsidianApi.vault().createFolder(path);
    },
    move: (file, to) => FileService.moveFile(file, to),
    relink: async (note, to) => {
        const file = ObsidianApi.vault().getAbstractFileByPath(note);
        if (!(file instanceof TFile)) return;
        const cache = ObsidianApi.metadataCache();
        const resolve = bookLinkResolver(
            (path) => {
                const exact = ObsidianApi.vault().getAbstractFileByPath(path);
                return exact instanceof TFile ? exact.path : null;
            },
            (link) => cache.getFirstLinkpathDest(link, file.path)?.path ?? null
        );
        // What the cache already says Obsidian updated is not written again.
        const frontmatter: Record<string, unknown> | undefined = cache.getFileCache(file)?.frontmatter;
        const cached = frontmatter?.[BOOK_LINK_KEY];
        if (relinkBook(cached, to, resolve) === null) return;
        await FrontmatterService.instance(file).update((frontmatter) => {
            const next = relinkBook(frontmatter[BOOK_LINK_KEY], to, resolve);
            if (next) frontmatter[BOOK_LINK_KEY] = next;
        });
    },
};

/** What the archive keeps in plugin data, and the one way to save it. */
export interface ArchiveHost {
    settings: { libraryArchive?: ArchiveRecords };
    saveSettings(): Promise<void>;
}

/** A move the archive made: the batch to take it back, and where the file is now. */
export interface ArchiveMove {
    batch: string | undefined;
    to: string;
    /** What was remembered of it before the move (a return), so an Undo can give it back. */
    record?: ArchiveRecord;
}

async function ensureFolder(port: MovePort, folder: string): Promise<void> {
    if (!folder || port.folderExists(folder)) return;
    await port.createFolder(folder);
}

/**
 * Move one file, and keep its book note pointing at it. Only the move can fail the archive: a link that
 * could not be rewritten is said in the log, and the file has moved.
 */
async function moveWithNote(port: MovePort, item: Pick<ShelfItem, "kind" | "note">, file: TFile, to: string): Promise<void> {
    await port.move(file, to);
    if (!item.note || item.kind === "article") return;
    try {
        await port.relink(item.note, to);
    } catch (error) {
        log.error(`[Library] the note ${item.note} could not be pointed at ${to}: ${String(error)}`);
    }
}

/** Remember what changed; a save that fails is said in the log — the move it follows is done. */
async function saveRecords(host: ArchiveHost, change: (records: ArchiveRecords) => void): Promise<void> {
    const records = normalizeArchiveRecords(host.settings.libraryArchive);
    change(records);
    host.settings.libraryArchive = records;
    try {
        await host.saveSettings();
    } catch (error) {
        log.error(`[Library] the archive's records could not be saved: ${String(error)}`);
    }
}

/** Give back what was remembered of an item a return took out of the archive, when the return is undone. */
export async function restoreRecord(path: string, record: ArchiveRecord, host: ArchiveHost): Promise<void> {
    await saveRecords(host, (records) => {
        records[path] = record;
    });
}

/** Put an item away (FR-8–FR-10). Throws when the move fails; nothing is remembered then. */
export async function archiveItem(item: ShelfItem, archive: string, port: ArchivePort, host: ArchiveHost, now = Date.now()): Promise<ArchiveMove> {
    const from = item.file;
    const file = from ? port.file(from) : null;
    if (!from || !file || item.kind === "path") throw new Error(`[Library] cannot archive ${item.id}`);
    // No folder to move it to (#909): it stays where it is, and only its note says it is archived.
    const to = archive ? archiveTarget(from, archive, (path) => port.exists(path)) : from;
    let batch: string | undefined;
    await withWriteBatch({ kind: "manual", ref: "library-archive", label: from }, async () => {
        batch = currentWriteBatch();
        if (to !== from) {
            await ensureFolder(port, archive);
            await moveWithNote(port, item, file, to);
        }
        // After the move: a note made now links the book where it is.
        await port.mark({ ...item, file: to, ...(item.kind === "article" ? { note: to } : {}) }, true);
    });
    if (to === from) return { batch, to };
    await saveRecords(host, (records) => {
        records[to] = { from, at: now };
    });
    return { batch, to };
}

/**
 * Take an item back to its shelf (FR-20): its `archived` mark taken away (#909), and — when its file lies
 * in the archive folder, `archive` as the setting holds it — the file moved back where it came from, in
 * one batch. `null` when it has nowhere to go (an article in the folder, articles off).
 */
export async function returnItem(item: ShelfItem, articles: string, port: ArchivePort, host: ArchiveHost, archive = ARCHIVE_DEFAULT): Promise<ArchiveMove | null> {
    const from = item.file;
    const file = from ? port.file(from) : null;
    if (!from || !file) throw new Error(`[Library] cannot return ${item.id}`);
    if (!isArchived(from, archive)) {
        // It never moved: only its mark goes.
        let kept: string | undefined;
        await withWriteBatch({ kind: "manual", ref: "library-archive", label: from }, async () => {
            kept = currentWriteBatch();
            await port.mark(item, false);
        });
        return { batch: kept, to: from };
    }
    const record = normalizeArchiveRecords(host.settings.libraryArchive)[from];
    const to = returnTarget(from, item.kind, record, { articles, folderExists: (folder) => port.folderExists(folder), exists: (path) => port.exists(path) });
    if (!to) return null;
    let batch: string | undefined;
    await withWriteBatch({ kind: "manual", ref: "library-archive", label: from }, async () => {
        batch = currentWriteBatch();
        await ensureFolder(port, to.includes("/") ? to.slice(0, to.lastIndexOf("/")) : "");
        await moveWithNote(port, item, file, to);
        await port.mark({ ...item, file: to, ...(item.kind === "article" ? { note: to } : {}) }, false);
    });
    await saveRecords(host, (records) => {
        delete records[from];
    });
    return { batch, to, ...(record ? { record } : {}) };
}

/**
 * *Move them* (FR-5): every archived item from the old archive folder into the new one, as one batch,
 * each keeping where it came from. Returns the batch. A failure stops the batch where it is.
 */
export async function moveArchive(items: readonly ShelfItem[], to: string, port: MovePort, host: ArchiveHost): Promise<string | undefined> {
    // Read before the moves: the rename follow may re-key or drop them while they happen.
    const known = normalizeArchiveRecords(host.settings.libraryArchive);
    const moves: { from: string; to: string }[] = [];
    let batch: string | undefined;
    try {
        await withWriteBatch({ kind: "manual", ref: "library-archive", label: to }, async () => {
            batch = currentWriteBatch();
            await ensureFolder(port, to);
            for (const item of items) {
                const file = item.file ? port.file(item.file) : null;
                if (!file || !item.file) continue;
                const target = archiveTarget(item.file, to, (path) => port.exists(path));
                await moveWithNote(port, item, file, target);
                moves.push({ from: item.file, to: target });
            }
        });
    } finally {
        // What did move keeps its record, whatever stopped the rest.
        await saveRecords(host, (records) => {
            for (const move of moves) {
                // Never moved before (archived where it was, #909): where it was is where it returns.
                const record = known[move.from] ?? { from: move.from, at: Date.now() };
                delete records[move.from];
                records[move.to] = record;
            }
        });
    }
    return batch;
}

/** *Leave them* (FR-5): forget the records; no file is written. */
export async function forgetArchive(paths: readonly string[], host: ArchiveHost): Promise<void> {
    await saveRecords(host, (records) => {
        for (const path of paths) delete records[path];
    });
}
