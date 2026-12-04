import { useEffect, useRef } from 'react';
import { useEditor, EditorContent, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';

// The Document pane's editor (openspec elaborate-ideas, D3): TipTap (MIT) over
// ProseMirror — a small Google-Docs-style surface: headings, bold / italic / strike /
// underline / inline code, bullet + numbered lists, links, code blocks, blockquotes,
// horizontal rules, pasted or dropped images (inlined as data URLs so the document stays
// one JSON blob the harness stores). `doc` is the stored ProseMirror JSON; every change
// calls `onChange(json)` and the popup autosaves. The parent remounts the editor (key) when
// a different elaborate idea opens, so the content prop is read once.

const BUTTONS = [
  { key: 'bold', label: 'B', title: 'Bold (Ctrl+B)', run: (e) => e.chain().focus().toggleBold().run(), active: (e) => e.isActive('bold'), cls: 'rte__b' },
  { key: 'italic', label: 'I', title: 'Italic (Ctrl+I)', run: (e) => e.chain().focus().toggleItalic().run(), active: (e) => e.isActive('italic'), cls: 'rte__i' },
  { key: 'underline', label: 'U', title: 'Underline (Ctrl+U)', run: (e) => e.chain().focus().toggleUnderline().run(), active: (e) => e.isActive('underline'), cls: 'rte__u' },
  { key: 'strike', label: 'S', title: 'Strikethrough', run: (e) => e.chain().focus().toggleStrike().run(), active: (e) => e.isActive('strike'), cls: 'rte__s' },
  { key: 'code', label: '</>', title: 'Inline code', run: (e) => e.chain().focus().toggleCode().run(), active: (e) => e.isActive('code') },
  { sep: true },
  { key: 'h1', label: 'H1', title: 'Heading 1', run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run(), active: (e) => e.isActive('heading', { level: 1 }) },
  { key: 'h2', label: 'H2', title: 'Heading 2', run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(), active: (e) => e.isActive('heading', { level: 2 }) },
  { key: 'h3', label: 'H3', title: 'Heading 3', run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(), active: (e) => e.isActive('heading', { level: 3 }) },
  { key: 'p', label: '¶', title: 'Paragraph', run: (e) => e.chain().focus().setParagraph().run(), active: (e) => e.isActive('paragraph') },
  { sep: true },
  { key: 'ul', label: '• list', title: 'Bullet list', run: (e) => e.chain().focus().toggleBulletList().run(), active: (e) => e.isActive('bulletList') },
  { key: 'ol', label: '1. list', title: 'Numbered list', run: (e) => e.chain().focus().toggleOrderedList().run(), active: (e) => e.isActive('orderedList') },
  { key: 'quote', label: '❝', title: 'Blockquote', run: (e) => e.chain().focus().toggleBlockquote().run(), active: (e) => e.isActive('blockquote') },
  { key: 'codeblock', label: '{ }', title: 'Code block', run: (e) => e.chain().focus().toggleCodeBlock().run(), active: (e) => e.isActive('codeBlock') },
  { key: 'hr', label: '—', title: 'Horizontal rule', run: (e) => e.chain().focus().setHorizontalRule().run(), active: () => false },
  { sep: true },
  { key: 'link', label: '🔗', title: 'Link (select text first)', run: setLink, active: (e) => e.isActive('link') },
  { key: 'image', label: '🖼', title: 'Insert image (or paste / drop one)', run: pickImage, active: () => false },
  { sep: true },
  { key: 'undo', label: '↶', title: 'Undo (Ctrl+Z)', run: (e) => e.chain().focus().undo().run(), active: () => false },
  { key: 'redo', label: '↷', title: 'Redo (Ctrl+Shift+Z)', run: (e) => e.chain().focus().redo().run(), active: () => false },
];

function setLink(editor) {
  const prev = editor.getAttributes('link').href || '';
  const url = window.prompt('Link URL (empty removes the link):', prev);
  if (url === null) return;
  if (!url.trim()) { editor.chain().focus().extendMarkRange('link').unsetLink().run(); return; }
  const href = /^[a-z][a-z0-9+.-]*:/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
  editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
}

function pickImage(editor) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = () => { const f = input.files?.[0]; if (f) insertImageFile(editor, f); };
  input.click();
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // keeps one document a sane JSON blob

function insertImageFile(editor, file) {
  if (!file.type.startsWith('image/')) return false;
  if (file.size > MAX_IMAGE_BYTES) { window.alert('Image too large (max 2 MB). Resize it first.'); return true; }
  const reader = new FileReader();
  reader.onload = () => editor.chain().focus().setImage({ src: String(reader.result), alt: file.name }).run();
  reader.readAsDataURL(file);
  return true;
}

export default function RichEditor({ doc, onChange, placeholder = 'Write the idea out: headings, lists, links, code… It saves as you type.' }) {
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
      }),
      Image.configure({ inline: false, allowBase64: true }),
      Placeholder.configure({ placeholder }),
    ],
    content: doc && typeof doc === 'object' ? doc : undefined,
    editorProps: {
      attributes: { class: 'rte__content', 'data-elaborate-editor': '' },
      handlePaste: (view, event) => {
        const files = Array.from(event.clipboardData?.files || []);
        const img = files.find((f) => f.type.startsWith('image/'));
        if (!img) return false;
        event.preventDefault();
        return insertImageFile(editorRef.current, img);
      },
      handleDrop: (view, event) => {
        const files = Array.from(event.dataTransfer?.files || []);
        const img = files.find((f) => f.type.startsWith('image/'));
        if (!img) return false;
        event.preventDefault();
        return insertImageFile(editorRef.current, img);
      },
    },
    onUpdate: ({ editor: e }) => onChangeRef.current?.(e.getJSON()),
  });
  const editorRef = useRef(editor);
  useEffect(() => { editorRef.current = editor; }, [editor]);

  // Re-render the toolbar's active states on every transaction (TipTap v3 keeps the editor
  // instance stable, so a selector is the way to subscribe).
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => (e ? BUTTONS.map((b) => (b.sep ? false : b.active(e))) : []),
  });

  if (!editor) return <div className="rte rte--loading">Loading editor…</div>;
  return (
    <div className="rte" data-elaborate-doc>
      <div className="rte__bar" role="toolbar" aria-label="Formatting">
        {BUTTONS.map((b, i) => (b.sep
          ? <span key={`sep${i}`} className="rte__sep" aria-hidden="true" />
          : (
            <button
              key={b.key}
              type="button"
              className={`rte__btn${b.cls ? ` ${b.cls}` : ''}${state?.[i] ? ' rte__btn--on' : ''}`}
              title={b.title}
              aria-pressed={state?.[i] || undefined}
              onMouseDown={(ev) => ev.preventDefault()}
              onClick={() => b.run(editor)}
              data-rte={b.key}
            >
              {b.label}
            </button>
          )))}
      </div>
      <EditorContent editor={editor} className="rte__scroll" />
    </div>
  );
}
