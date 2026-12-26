import { describe, expect, it } from "vitest";
import {
  attachmentUploadPath,
  buildAttachmentPrompt,
  collectComposerAttachments,
  readComposerAttachment,
  MAX_ATTACHMENT_BYTES,
  stripAttachmentPrompt,
  visibleUserMessageText,
  estimateComposerContext,
  formatContextEstimate,
  mergeAttachments,
  parseComposerDraft,
  queueDisplayMessage,
  queuePreviewText,
  queuedAttachmentMeta,
  restoreQueuedDraft,
  sendBlockReason,
  stringifyComposerDraft,
  approvalSummary,
  type ComposerAttachment
} from "./composer-attachments";

function attachment(
  partial: Partial<ComposerAttachment> & Pick<ComposerAttachment, "id" | "name">
): ComposerAttachment {
  const text = partial.text;
  const bytes = partial.bytes ?? new TextEncoder().encode(text ?? partial.name);
  return {
    size: bytes.byteLength,
    mime: "text/plain",
    kind: "text",
    bytes,
    ...partial
  };
}

describe("composer attachments", () => {
  it("builds upload paths, prompts and context estimates", () => {
    expect(attachmentUploadPath("notes.md", 1700000000000)).toBe(
      ".codex-uploads/1700000000000-notes.md"
    );
    const prompt = buildAttachmentPrompt([
      { name: "notes.md", path: ".codex-uploads/1-notes.md", kind: "text", text: "hello" },
      { name: "shot.png", path: ".codex-uploads/1-shot.png", kind: "image" }
    ]);
    expect(prompt).toContain("`.codex-uploads/1-notes.md`");
    expect(prompt).toContain('<file path=".codex-uploads/1-notes.md">');
    expect(prompt).toContain("已作为本轮输入直接附加");
    expect(prompt).toContain("shot.png");
    expect(prompt).toContain("`.codex-uploads/1-shot.png`");
    expect(
      formatContextEstimate("abcd", [attachment({ id: "1", name: "a.txt", text: "hello" })])
    ).toContain("tokens");
    expect(estimateComposerContext("abcd", []).tokens).toBe(1);
  });

  it("merges attachments with count and size limits", async () => {
    const first = await collectComposerAttachments(
      [],
      [
        {
          name: "a.txt",
          type: "text/plain",
          size: 5,
          arrayBuffer: async () => new TextEncoder().encode("hello").buffer
        }
      ],
      () => "att-1"
    );
    expect(first.items).toHaveLength(1);
    expect(first.items[0]?.kind).toBe("text");
    const overflow = mergeAttachments(
      Array.from({ length: 8 }, (_, index) =>
        attachment({ id: String(index), name: `${index}.txt` })
      ),
      [attachment({ id: "x", name: "more.txt" })]
    );
    expect(overflow.error).toContain("最多添加");
    expect(overflow.items).toHaveLength(8);
  });

  it("round-trips drafts and queue previews", () => {
    const item = attachment({ id: "1", name: "note.txt", text: "saved" });
    const raw = stringifyComposerDraft("draft text", [item]);
    const parsed = parseComposerDraft(raw);
    expect(parsed.text).toBe("draft text");
    expect(parsed.attachments[0]?.text).toBe("saved");
    expect(parseComposerDraft("plain draft").text).toBe("plain draft");
    expect(
      queuePreviewText({
        message: "expanded file contents ".repeat(20),
        options: { displayMessage: "please review this" }
      })
    ).toBe("please review this");
    expect(queueDisplayMessage({ message: "fallback" })).toBe("fallback");
    expect(
      queuedAttachmentMeta({
        attachments: [{ name: "a.png", path: ".codex-uploads/a.png", kind: "image" }]
      })
    ).toEqual([{ name: "a.png", path: ".codex-uploads/a.png", kind: "image" }]);
  });

  it("keeps small images unchanged and infers a camera file's missing MIME type", async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const result = await readComposerAttachment(
      {
        name: "IMG_1234.JPG",
        size: bytes.byteLength,
        arrayBuffer: async () => bytes.buffer
      },
      "photo"
    );
    expect(result).toMatchObject({
      id: "photo",
      name: "IMG_1234.JPG",
      size: bytes.byteLength,
      mime: "image/jpeg",
      kind: "image",
      bytes
    });
    expect(result.previewUrl).toBe(`data:image/jpeg;base64,${btoa(String.fromCharCode(...bytes))}`);
  });

  it("still rejects oversized non-photo files without reading their content", async () => {
    for (const [name, type] of [
      ["archive.zip", "application/zip"],
      ["animation.gif", "image/gif"]
    ]) {
      let read = false;
      await expect(
        readComposerAttachment(
          {
            name: name!,
            type: type!,
            size: MAX_ATTACHMENT_BYTES + 1,
            arrayBuffer: async () => {
              read = true;
              return new ArrayBuffer(0);
            }
          },
          "oversized"
        )
      ).rejects.toThrow("超过 2.0 MB 限制");
      expect(read).toBe(false);
    }
  });

  it("explains send blocks and pending approvals without blocking the composer", () => {
    expect(sendBlockReason({ hasSession: false, hasProvider: true, hasContent: true })).toContain(
      "Session"
    );
    expect(sendBlockReason({ hasSession: true, hasProvider: false, hasContent: true })).toContain(
      "Provider"
    );
    expect(sendBlockReason({ hasSession: true, hasProvider: true, hasContent: false })).toContain(
      "附件"
    );
    expect(sendBlockReason({ hasSession: true, hasProvider: true, hasContent: true })).toBeNull();
    expect(
      sendBlockReason({
        hasSession: true,
        hasProvider: true,
        hasContent: true,
        preparingAttachments: true
      })
    ).toBe("正在处理附件，请稍候");
    expect(approvalSummary(0)).toBeNull();
    expect(approvalSummary(2)).toContain("待审批 2 条");
  });

  it("returns a queued turn to the composer without duplicating saved attachments", () => {
    const queued = {
      message: "image.png",
      options: {
        displayMessage: "看这张图",
        attachments: [
          { name: "image.png", path: ".codex-uploads/1-image.png", kind: "image" as const }
        ]
      }
    };
    const restored = restoreQueuedDraft("", [], queued, () => "restored-1");
    expect(restored).toMatchObject({
      text: "看这张图",
      appended: false,
      attachments: [
        {
          id: "restored-1",
          name: "image.png",
          existingPath: ".codex-uploads/1-image.png",
          kind: "image"
        }
      ]
    });

    const again = restoreQueuedDraft("看这张图", restored.attachments, queued, () => "restored-2");
    expect(again.text).toBe("看这张图");
    expect(again.appended).toBe(false);
    expect(again.attachments).toHaveLength(1);

    const appended = restoreQueuedDraft("已有草稿", [], queued, () => "restored-3");
    expect(appended.appended).toBe(true);
    expect(appended.text).toBe("已有草稿\n\n看这张图");

    const namesOnly = restoreQueuedDraft(
      "",
      [],
      {
        message: "image.png",
        options: {
          displayMessage: "image.png",
          attachments: [
            { name: "image.png", path: ".codex-uploads/1-image.png", kind: "image" as const }
          ]
        }
      },
      () => "restored-4"
    );
    expect(namesOnly.text).toBe("");
    expect(namesOnly.attachments[0]?.existingPath).toBe(".codex-uploads/1-image.png");
  });
});

describe("visible user attachment text", () => {
  const attachments = [
    { name: "image.png", path: ".codex-uploads/1-image.png", kind: "image" as const }
  ];

  it("keeps the real image path in the model prompt", () => {
    expect(buildAttachmentPrompt(attachments)).toContain("`.codex-uploads/1-image.png`");
  });

  it("strips the model-only attachment prompt from chat text", () => {
    expect(
      stripAttachmentPrompt(
        "看这张图\n\n以下图片已作为本轮输入直接附加，请基于图片内容作答，不要只重复文件路径：\n- `a.png`"
      )
    ).toBe("看这张图");
  });

  it("hides filename-only fallbacks and prefers displayMessage", () => {
    expect(visibleUserMessageText("image.png", { attachments })).toBe("");
    expect(
      visibleUserMessageText(
        "以下图片已作为本轮输入直接附加，请基于图片内容作答，不要只重复文件路径：\n- image.png",
        {
          attachments
        }
      )
    ).toBe("");
    expect(
      visibleUserMessageText("runtime prompt", {
        attachments,
        displayMessage: "看这张图"
      })
    ).toBe("看这张图");
  });
});
