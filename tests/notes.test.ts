import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { Note } from "../src/types";
import i18n from "../src/i18n";

jest.mock("../src/shared/firebase", () => ({
  app: { mocked: true },
  db: { mocked: true },
}));
jest.mock("firebase/firestore", () => ({
  addDoc: jest.fn(),
  collection: jest.fn(() => ({ path: "notes" })),
  deleteDoc: jest.fn(),
  doc: jest.fn((...parts: unknown[]) => ({ parts })),
  getDocs: jest.fn(),
  query: jest.fn((...parts: unknown[]) => parts),
  serverTimestamp: jest.fn(() => "SERVER_TIMESTAMP"),
  updateDoc: jest.fn(),
  where: jest.fn(),
}));
jest.mock("firebase/ai", () => ({
  getAI: jest.fn(() => ({ mocked: true })),
  getGenerativeModel: jest.fn(),
  GoogleAIBackend: jest.fn(),
  ThinkingLevel: { MINIMAL: "MINIMAL" },
}));

const dbApi = jest.requireMock("firebase/firestore") as Record<
  string,
  jest.Mock
>;
const aiApi = jest.requireMock("firebase/ai") as Record<string, jest.Mock>;
const { analyzeNote, createUserNote, deleteUserNote, updateUserNote } =
  jest.requireActual(
    "../src/shared/notes",
  ) as typeof import("../src/shared/notes");
const note: Note = {
  id: "note-1",
  title: "Planning",
  content: "Discussed milestones.",
  folderId: "folder-1",
  updatedAt: "Nov 24, 2026",
  summary: "Milestones were agreed.",
  keyTopics: ["Milestones"],
  decisions: ["Ship in December"],
  actionItems: ["Prepare a release plan"],
};
const mockGenerateContent =
  jest.fn<(prompt: string) => Promise<{ response: { text: () => string } }>>();

beforeEach(async () => {
  await i18n.changeLanguage("en");
  dbApi.addDoc.mockReset();
  dbApi.deleteDoc.mockReset();
  dbApi.updateDoc.mockReset();
  aiApi.getGenerativeModel.mockReset();
  mockGenerateContent.mockReset();
  aiApi.getGenerativeModel.mockReturnValue({
    generateContent: mockGenerateContent,
  } as unknown as never);
});

describe("note data access", () => {
  it("creates a note with generated analysis and ownership fields", async () => {
    dbApi.addDoc.mockResolvedValue({ id: "note-1" } as never);

    const created = await createUserNote("user-1", {
      title: note.title,
      content: note.content,
      folderId: note.folderId,
      summary: note.summary,
      keyTopics: note.keyTopics,
      decisions: note.decisions,
      actionItems: note.actionItems,
    });

    expect(dbApi.addDoc).toHaveBeenCalledWith(
      { path: "notes" },
      expect.objectContaining({
        userId: "user-1",
        title: note.title,
        summary: note.summary,
        keyTopics: note.keyTopics,
        decisions: note.decisions,
        actionItems: note.actionItems,
      }),
    );
    expect(created).toMatchObject({
      ...note,
      id: "note-1",
      updatedAt: expect.any(String),
    });
  });

  it("updates note content and every analysis result field", async () => {
    await updateUserNote("user-1", note);

    expect(dbApi.updateDoc).toHaveBeenCalledWith(
      { parts: [{ mocked: true }, "notes", "note-1"] },
      expect.objectContaining({
        userId: "user-1",
        title: note.title,
        content: note.content,
        folderId: note.folderId,
        summary: note.summary,
        keyTopics: note.keyTopics,
        decisions: note.decisions,
        actionItems: note.actionItems,
      }),
    );
  });

  it("deletes a note by its document ID", async () => {
    await deleteUserNote("note-1");
    expect(dbApi.deleteDoc).toHaveBeenCalledWith({
      parts: [{ mocked: true }, "notes", "note-1"],
    });
  });
});

describe("Gemini note analysis", () => {
  it("parses a valid structured response and includes the requested output language in the prompt", async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () =>
          JSON.stringify({
            summary: "A concise summary.",
            keyTopics: ["Scope"],
            decisions: ["Keep the MVP small"],
            actionItems: ["Review scope"],
          }),
      },
    });

    await expect(
      analyzeNote("Meeting text", "en", "Planning"),
    ).resolves.toEqual({
      summary: "A concise summary.",
      keyTopics: ["Scope"],
      decisions: ["Keep the MVP small"],
      actionItems: ["Review scope"],
    });
    expect(mockGenerateContent.mock.calls[0]?.[0]).toContain(
      "Write all values in English",
    );
  });

  it("normalizes a malformed JSON response into an application error", async () => {
    mockGenerateContent.mockResolvedValue({
      response: { text: () => "{invalid json" },
    });
    await expect(analyzeNote("Meeting text", "uk", "Planning")).rejects.toThrow(
      i18n.t("errors.geminiParse"),
    );
  });

  it("handles an empty summary in a valid response", async () => {
    mockGenerateContent.mockResolvedValue({
      response: {
        text: () =>
          JSON.stringify({
            summary: " ",
            keyTopics: [],
            decisions: [],
            actionItems: [],
          }),
      },
    });
    await expect(analyzeNote("Meeting text", "uk", "Planning")).rejects.toThrow(
      i18n.t("errors.geminiGeneric"),
    );
  });

  it("maps a Gemini request failure to a retryable application message", async () => {
    mockGenerateContent.mockRejectedValue(
      new Error("Overloaded prefill queue"),
    );
    await expect(analyzeNote("Meeting text", "uk", "Planning")).rejects.toThrow(
      i18n.t("errors.geminiOverloaded"),
    );
  });
});
