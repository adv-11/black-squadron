import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { ClipboardPasteIcon, CopyIcon, LockKeyholeIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { readTextFromClipboard, writeTextToClipboard } from "../../hooks/useCopyToClipboard";
import {
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem,
  subscribeLocalStorageKey,
} from "../../hooks/useLocalStorage";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";

export default function Scratchpad({ scope, label }: { scope: string; label: string }) {
  const gt = useGT();
  const editorId = useId();
  const storageKey = `t3code:workbench:scratchpad:${scope}`;
  const [note, setNote] = useState(() => {
    try {
      return { text: getLocalStorageItem(storageKey, Schema.String) ?? "", saved: true };
    } catch {
      return { text: "", saved: false };
    }
  });
  const [notice, setNotice] = useState("");
  const editor = useRef<HTMLTextAreaElement>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- applies cross-tab storage events to the editor while preserving an unsaved draft
  useEffect(
    () =>
      subscribeLocalStorageKey(storageKey, () => {
        try {
          const text = getLocalStorageItem(storageKey, Schema.String) ?? "";
          setNote((current) => (current.saved ? { text, saved: true } : current));
        } catch {
          setNote((current) => ({ ...current, saved: false }));
        }
      }),
    [storageKey],
  );

  function save(text: string) {
    setNotice("");
    try {
      if (text) setLocalStorageItem(storageKey, text, Schema.String);
      else removeLocalStorageItem(storageKey);
      setNote({ text, saved: true });
    } catch {
      setNote({ text, saved: false });
    }
  }

  async function paste() {
    try {
      const text = await readTextFromClipboard();
      const field = editor.current;
      if (!field || !text) return;
      field.focus();
      field.setRangeText(text, field.selectionStart, field.selectionEnd, "end");
      save(field.value);
    } catch {
      setNotice(gt`Use your usual paste shortcut in the notes field.`);
      editor.current?.focus();
    }
  }

  async function copy() {
    try {
      if (await writeTextToClipboard(note.text)) setNotice(gt`Copied`);
    } catch {
      setNotice(gt`Select text in the notes field and use your usual copy shortcut.`);
      editor.current?.focus();
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <label className="min-w-0 truncate text-sm font-medium" htmlFor={editorId}>
          {label}
        </label>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          <LockKeyholeIcon aria-hidden="true" className="size-3.5" />
          {gt`This browser only`}
        </span>
      </div>
      <Textarea
        id={editorId}
        ref={editor}
        rows={10}
        spellCheck={false}
        value={note.text}
        placeholder={gt`Jot down a thought or paste something to keep.`}
        onChange={(event) => save(event.currentTarget.value)}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground" role="status">
          {!note.saved
            ? gt`Local storage is unavailable. Copy your notes before closing.`
            : notice || (note.text ? gt`Saved locally` : "")}
        </span>
        <div className="ms-auto flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => void paste()}>
            <ClipboardPasteIcon aria-hidden="true" />
            {gt`Paste`}
          </Button>
          <Button variant="outline" size="sm" disabled={!note.text} onClick={() => void copy()}>
            <CopyIcon aria-hidden="true" />
            {gt`Copy notes`}
          </Button>
        </div>
      </div>
    </div>
  );
}
