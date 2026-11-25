import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { CreateNoteDialog } from "../src/components/CreateNoteDialog";
import { NoteAnalysisEditor } from "../src/components/NoteAnalysisEditor";
import type { Note } from "../src/types";
import i18n from "../src/i18n";

const note: Note = {
  id: "note-1",
  title: "Planning",
  content: "Notes",
  folderId: "folder-1",
  updatedAt: "Today",
  summary: "Old summary",
  keyTopics: ["Old topic"],
  decisions: ["Old decision"],
  actionItems: ["Old action"],
};

beforeEach(async () => {
  await i18n.changeLanguage("en");
});

describe("note form requirements", () => {
  it("requires a title, folder, and note text before the form is valid", () => {
    render(
      <CreateNoteDialog
        folders={[{ id: "folder-1", name: "Work", color: "blue" }]}
        initialFolderId="folder-1"
        onClose={jest.fn()}
        onCreate={jest.fn(async () => undefined)}
      />,
    );

    const form = screen.getByRole("dialog").querySelector("form");
    expect(form).not.toBeNull();
    expect(form?.checkValidity()).toBe(false);
    expect((screen.getByLabelText("Title") as HTMLInputElement).required).toBe(
      true,
    );
    expect(
      (form?.querySelector("textarea[required]") as HTMLTextAreaElement)
        .required,
    ).toBe(true);

    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Planning" },
    });
    fireEvent.change(
      form?.querySelector("textarea[required]") as HTMLTextAreaElement,
      { target: { value: "Meeting notes" } },
    );
    expect(form?.checkValidity()).toBe(true);
  });
});

describe("AI summary editing", () => {
  it("saves the edited summary, topics, decisions, and action items on the note", () => {
    const onSave = jest.fn<(updated: Note) => void>();
    render(
      <NoteAnalysisEditor note={note} onSave={onSave} onCancel={jest.fn()} />,
    );

    fireEvent.change(screen.getByLabelText("Short summary"), {
      target: { value: "Updated summary" },
    });
    fireEvent.change(screen.getByLabelText("Key topics"), {
      target: { value: "Roadmap\nBudget" },
    });
    fireEvent.change(screen.getByLabelText("Decisions"), {
      target: { value: "Approve roadmap" },
    });
    fireEvent.change(screen.getByLabelText("Planned actions"), {
      target: { value: "Share the plan\nSchedule review" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save summary" }));

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "note-1",
        summary: "Updated summary",
        keyTopics: ["Roadmap", "Budget"],
        decisions: ["Approve roadmap"],
        actionItems: ["Share the plan", "Schedule review"],
      }),
    );
  });
});
