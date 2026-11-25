import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import i18n from "../src/i18n";

jest.mock("../src/shared/firebase", () => ({
  app: { mocked: true },
  auth: { currentUser: { uid: "user-1" } },
}));
jest.mock("firebase/firestore", () => {
  const events: string[] = [];
  const folderRef = { path: "folders/folder-1" };
  const noteRef = { path: "notes/note-1" };
  const docsBatches: Array<{ docs: Array<{ ref: typeof noteRef }> }> = [];
  return {
    __events: events,
    __docsBatches: docsBatches,
    collection: jest.fn((_db: unknown, path: string) => ({ path })),
    deleteDoc: jest.fn(async () => {
      events.push("delete-folder");
    }),
    doc: jest.fn((...parts: unknown[]) =>
      parts.length === 1
        ? { id: "new-folder", path: "folders/new-folder" }
        : folderRef,
    ),
    getDoc: jest.fn(),
    getDocs: jest.fn(async () => docsBatches.shift()),
    getFirestore: jest.fn(() => ({ mocked: true })),
    limit: jest.fn((value: number) => value),
    query: jest.fn((...parts: unknown[]) => parts),
    serverTimestamp: jest.fn(() => "SERVER_TIMESTAMP"),
    setDoc: jest.fn(),
    updateDoc: jest.fn(),
    where: jest.fn((...parts: unknown[]) => parts),
    writeBatch: jest.fn(() => ({
      set: jest.fn(),
      delete: jest.fn((ref: typeof noteRef) => {
        events.push(`delete-${ref.path}`);
      }),
      commit: jest.fn(async () => {
        events.push("commit-notes");
      }),
    })),
  };
});

const dbApi = jest.requireMock("firebase/firestore") as Record<
  string,
  jest.Mock
>;
const { createUserFolder, deleteFolderAndNotes } = jest.requireActual(
  "../src/shared/folders",
) as typeof import("../src/shared/folders");
const testHooks = jest.requireMock("firebase/firestore") as {
  __events: string[];
  __docsBatches: Array<{
    empty: boolean;
    docs: Array<{ ref: { path: string } }>;
  }>;
};

beforeEach(async () => {
  await i18n.changeLanguage("en");
  testHooks.__events.length = 0;
  testHooks.__docsBatches.length = 0;
  dbApi.setDoc.mockReset();
  dbApi.getDoc.mockReset();
  dbApi.getDoc.mockResolvedValue({
    exists: () => true,
    data: () => ({ userId: "user-1" }),
  } as never);
  dbApi.getDocs.mockReset();
  dbApi.getDocs.mockImplementation(
    async () => testHooks.__docsBatches.shift() as never,
  );
});

describe("folder data access", () => {
  it("creates a folder with its owner and Firestore timestamps", async () => {
    await createUserFolder("  Planning  ");

    expect(dbApi.setDoc).toHaveBeenCalledWith(expect.anything(), {
      name: "Planning",
      userId: "user-1",
      createdAt: "SERVER_TIMESTAMP",
      updatedAt: "SERVER_TIMESTAMP",
    });
  });

  it("rejects an empty or overlong folder name before writing", async () => {
    await expect(createUserFolder("  ")).rejects.toThrow(
      i18n.t("errors.folderName"),
    );
    await expect(createUserFolder("x".repeat(101))).rejects.toThrow(
      i18n.t("errors.folderName"),
    );
    expect(dbApi.setDoc).not.toHaveBeenCalled();
  });

  it("deletes the current user’s associated notes in batches before deleting the folder", async () => {
    testHooks.__docsBatches.push(
      { empty: false, docs: [{ ref: { path: "notes/note-1" } }] },
      { empty: true, docs: [] },
    );

    await deleteFolderAndNotes("folder-1");

    expect(testHooks.__events).toEqual([
      "delete-notes/note-1",
      "commit-notes",
      "delete-folder",
    ]);
    expect(dbApi.where).toHaveBeenCalledWith("userId", "==", "user-1");
    expect(dbApi.where).toHaveBeenCalledWith("folderId", "==", "folder-1");
  });

  it("refuses to delete another user’s folder", async () => {
    dbApi.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ userId: "someone-else" }),
    } as never);
    await expect(deleteFolderAndNotes("folder-1")).rejects.toThrow(
      i18n.t("errors.folderAccess"),
    );
    expect(dbApi.deleteDoc).not.toHaveBeenCalled();
  });
});
