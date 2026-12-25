import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  MARKDOWN_MAX_BLOCK_DEPTH,
  MARKDOWN_MAX_INLINE_DEPTH,
  QUOTE_WHOLE_TURN_LIMIT,
  externalUrl,
  markdownInlineText,
  parseMarkdown,
  parseMarkdownInline,
  quoteIntoDraft,
  quoteSource,
  type MarkdownBlock,
  type MarkdownInline,
} from "../packages/domain/markdown";
import { Markdown } from "../apps/desktop/renderer/components/markdown";

const text = (value: string): MarkdownInline => ({ type: "text", text: value });
const html = (source: string) =>
  renderToStaticMarkup(createElement(Markdown, { text: source }));

function inlineDepth(nodes: MarkdownInline[]): number {
  let depth = 0;
  for (const node of nodes)
    if ("children" in node)
      depth = Math.max(depth, 1 + inlineDepth(node.children));
  return depth;
}

function blockDepth(blocks: MarkdownBlock[]): number {
  let depth = 0;
  for (const block of blocks) {
    if (block.type === "quote")
      depth = Math.max(depth, 1 + blockDepth(block.children));
    if (block.type === "list")
      for (const item of block.items)
        depth = Math.max(depth, 1 + blockDepth(item.children));
  }
  return depth;
}

describe("markdown blocks", () => {
  it("reads headings, paragraphs with line breaks and rules", () => {
    expect(
      parseMarkdown("# Title #\n\nfirst\nsecond\n\n---\n####### seven"),
    ).toEqual([
      { type: "heading", level: 1, children: [text("Title")] },
      {
        type: "paragraph",
        children: [text("first"), { type: "break" }, text("second")],
      },
      { type: "rule" },
      { type: "paragraph", children: [text("####### seven")] },
    ]);
  });

  it("reads nested ordered, unordered and task lists", () => {
    const [list] = parseMarkdown(
      "1. one\n  - nested\n  - [x] done\n  - [ ] open\n\n     more of open\n2. two\n\nafter",
    );
    expect(list).toMatchObject({
      type: "list",
      ordered: true,
      start: 1,
      items: [
        {
          checked: null,
          children: [
            { type: "paragraph", children: [text("one")] },
            {
              type: "list",
              ordered: false,
              items: [
                { checked: null },
                { checked: true, children: [{ children: [text("done")] }] },
                {
                  checked: false,
                  children: [
                    { children: [text("open")] },
                    { children: [text("more of open")] },
                  ],
                },
              ],
            },
          ],
        },
        { checked: null, children: [{ children: [text("two")] }] },
      ],
    });
    expect(parseMarkdown("3) c\n4) d")[0]).toMatchObject({
      ordered: true,
      start: 3,
      items: [{}, {}],
    });
  });

  it("reads block quotes and GitHub alerts", () => {
    expect(parseMarkdown("> quoted\n> - item")).toMatchObject([
      {
        type: "quote",
        alert: null,
        children: [{ type: "paragraph" }, { type: "list" }],
      },
    ]);
    expect(parseMarkdown("> [!WARNING]\n> Careful.")).toEqual([
      {
        type: "quote",
        alert: "warning",
        children: [{ type: "paragraph", children: [text("Careful.")] }],
      },
    ]);
    expect(parseMarkdown("> [!BOGUS]\n> x")[0]).toMatchObject({ alert: null });
  });

  it("reads fenced code with a language and keeps an unterminated fence as code", () => {
    expect(
      parseMarkdown("```TS title=a\nlet a = `x`;\n# not a heading\n```\nafter"),
    ).toEqual([
      {
        type: "code",
        language: "ts",
        text: "let a = `x`;\n# not a heading",
        closed: true,
      },
      { type: "paragraph", children: [text("after")] },
    ]);
    expect(parseMarkdown("before\n~~~\n*raw*\n\n- still code")).toEqual([
      { type: "paragraph", children: [text("before")] },
      {
        type: "code",
        language: "",
        text: "*raw*\n\n- still code",
        closed: false,
      },
    ]);
    // A longer fence may hold a shorter one.
    expect(parseMarkdown("````md\n```js\nx\n```\n````")[0]).toMatchObject({
      text: "```js\nx\n```",
      closed: true,
    });
  });

  it("reads pipe tables with alignment and escaped pipes", () => {
    expect(
      parseMarkdown("| a | b |\n|:--|--:|\n| 1 | `x\\|y` |\n| only |\nrest"),
    ).toEqual([
      {
        type: "table",
        align: ["left", "right"],
        head: [[text("a")], [text("b")]],
        rows: [
          [[text("1")], [{ type: "code", text: "x|y" }]],
          [[text("only")], []],
        ],
      },
      { type: "paragraph", children: [text("rest")] },
    ]);
    // A pipe in prose with a rule under it is not a table.
    expect(parseMarkdown("a | b\n---").map((b) => b.type)).toEqual([
      "paragraph",
      "rule",
    ]);
  });

  it("caps block nesting", () => {
    const quotes = parseMarkdown("> ".repeat(500) + "deep");
    expect(blockDepth(quotes)).toBe(MARKDOWN_MAX_BLOCK_DEPTH);
    const lists = parseMarkdown("- ".repeat(500) + "deep");
    expect(blockDepth(lists)).toBe(MARKDOWN_MAX_BLOCK_DEPTH);
  });
});

describe("markdown inline", () => {
  it("reads code, bold, italic, strikethrough and links", () => {
    expect(
      parseMarkdownInline(
        "a **b** *c* _d_ ~~e~~ `f*g*` ***h*** [site *x*](https://a.example/p_(q)) end",
      ),
    ).toEqual([
      text("a "),
      { type: "strong", children: [text("b")] },
      text(" "),
      { type: "em", children: [text("c")] },
      text(" "),
      { type: "em", children: [text("d")] },
      text(" "),
      { type: "strike", children: [text("e")] },
      text(" "),
      { type: "code", text: "f*g*" },
      text(" "),
      { type: "em", children: [{ type: "strong", children: [text("h")] }] },
      text(" "),
      {
        type: "link",
        href: "https://a.example/p_(q)",
        children: [text("site "), { type: "em", children: [text("x")] }],
      },
      text(" end"),
    ]);
  });

  it("links bare addresses without their trailing punctuation", () => {
    expect(
      parseMarkdownInline("See https://a.example/x_y. Or <https://b.example>!"),
    ).toEqual([
      text("See "),
      {
        type: "link",
        href: "https://a.example/x_y",
        children: [text("https://a.example/x_y")],
      },
      text(". Or "),
      {
        type: "link",
        href: "https://b.example",
        children: [text("https://b.example")],
      },
      text("!"),
    ]);
  });

  it.each([
    "snake_case_name and __init__.py and _private_/dir",
    "src/**/*.ts, *.ts and tests/*.test.ts",
    "C:\\Users\\some_one\\*.txt and \\\\server\\share",
    "2 * 3 * 4 and a_b * c_d",
    "foo* and bar*",
    "~/notes and ~5 minutes ~ 10",
    "**kwargs, *args",
    "an unclosed [bracket and a lone ] and ](x)",
    "``unclosed code and `mismatched",
  ])("leaves %j as it was written", (source) => {
    expect(parseMarkdownInline(source)).toEqual([text(source)]);
  });

  it("keeps HTML as literal text", () => {
    const source =
      '<script>alert(1)</script> <img src=x onerror="y"> <b>bold</b>';
    expect(parseMarkdownInline(source)).toEqual([text(source)]);
    expect(parseMarkdown(`<div>\n${source}\n</div>`)).toEqual([
      {
        type: "paragraph",
        children: [
          text("<div>"),
          { type: "break" },
          text(source),
          { type: "break" },
          text("</div>"),
        ],
      },
    ]);
  });

  it("honours backslash escapes for Markdown marks", () => {
    expect(
      parseMarkdownInline("\\*not em\\* and \\[x\\](y) 1\\. foo\\_bar"),
    ).toEqual([text("*not em* and [x](y) 1. foo_bar")]);
  });

  it("caps inline nesting and keeps the rest literal", () => {
    const tree = parseMarkdownInline(
      "*a _b ".repeat(200) + "c_ d* ".repeat(200),
    );
    expect(inlineDepth(tree)).toBeLessThanOrEqual(MARKDOWN_MAX_INLINE_DEPTH);
    expect(inlineDepth(tree)).toBeGreaterThan(1);
    expect(markdownInlineText(tree)).toContain("a b");
  });
});

describe("markdown on hostile input", () => {
  const size = 200_000;
  const cases: Record<string, string> = {
    "open brackets": "[".repeat(size),
    stars: "*".repeat(size),
    backticks: "`".repeat(size),
    pipes: "|".repeat(size),
    "pipes after a table": `|a|b|\n|-|-|\n${"|".repeat(size)}`,
    "pipe lines": "|\n".repeat(size / 2),
    "half links": "[a](".repeat(size / 4),
    "unclosed emphasis": "*a ".repeat(size / 3),
    "closers without openers": "a* ".repeat(size / 3),
    "openers then closers": "*a ".repeat(size / 6) + "a* ".repeat(size / 6),
    "openers of one mark, closers of another":
      "_a ".repeat(size / 6) + "a* ".repeat(size / 6),
    "deep emphasis": "**a _b ".repeat(size / 14) + "c_ d** ".repeat(size / 14),
    "brackets around emphasis":
      "[*".repeat(size / 4) + "*](x)".repeat(size / 10),
    "growing backtick runs": Array.from(
      { length: 620 },
      (_, i) => "`".repeat(i + 1) + "a",
    ).join(""),
    "quote marks": ">".repeat(size),
    "nested quotes": "> ".repeat(size / 2),
    "nested bullets": "- ".repeat(size / 2),
    "many list items": "- a\n\n\n".repeat(size / 6),
    "deepening indents": Array.from(
      { length: 620 },
      (_, i) => `${" ".repeat(i)}- a`,
    ).join("\n"),
    backslashes: "\\".repeat(size),
    "address starts": "http://".repeat(size / 7),
    "angle brackets": "<".repeat(size),
    "blank lines": `${"\n".repeat(size)}x`,
    "unterminated fence": "```\n" + "`".repeat(size),
  };
  it.each(Object.entries(cases))("reads %s in linear time", (_name, source) => {
    expect(source.length).toBeGreaterThanOrEqual(190_000);
    const started = performance.now();
    const tree = parseMarkdown(source);
    const elapsed = performance.now() - started;
    expect(elapsed).toBeLessThan(1000);
    expect(tree.length).toBeGreaterThan(0);
    expect(blockDepth(tree)).toBeLessThanOrEqual(MARKDOWN_MAX_BLOCK_DEPTH);
  });
});

describe("markdown helpers", () => {
  it("opens only plain http and https addresses", () => {
    expect(externalUrl("https://example.com/a?b=c#d")).toBe(
      "https://example.com/a?b=c#d",
    );
    expect(externalUrl("HTTP://Example.com")).toBe("http://example.com/");
    for (const href of [
      "javascript:alert(1)",
      "file:///etc/passwd",
      "data:text/html,x",
      "vscode://open",
      "mailto:a@b.example",
      "//example.com",
      "docs/readme.md",
      "https://user:pass@example.com/",
      "https://",
      `https://example.com/${"a".repeat(3000)}`,
    ])
      expect(externalUrl(href)).toBeNull();
  });

  it("quotes text into a draft", () => {
    expect(quoteIntoDraft("", "one\n\ntwo\n")).toBe("> one\n>\n> two\n\n");
    expect(quoteIntoDraft("typed already  \n", "a\r\nb")).toBe(
      "typed already\n\n> a\n> b\n\n",
    );
    expect(quoteIntoDraft("kept", "  \n")).toBe("kept");
  });

  it("quotes the selection, else a short turn, else nothing", () => {
    expect(quoteSource("picked", "whole turn")).toBe("picked");
    expect(quoteSource("  ", "whole turn")).toBe("whole turn");
    expect(quoteSource("", "x".repeat(QUOTE_WHOLE_TURN_LIMIT))).not.toBeNull();
    expect(quoteSource("", "x".repeat(QUOTE_WHOLE_TURN_LIMIT + 1))).toBeNull();
    expect(quoteSource("", "   ")).toBeNull();
  });
});

describe("markdown rendering", () => {
  it("escapes HTML and never emits an anchor", () => {
    const out = html(
      '<img src=x onerror="alert(1)"> [go](https://example.com/a) [bad](javascript:alert(1)) [file](docs/a.md)',
    );
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;img src=x");
    expect(out).not.toContain("<a ");
    expect(out).not.toContain("href");
    // An http link is a button whose name includes the address.
    expect(out).toMatch(
      /<button type="button" class="md-link">go<span class="md-address"> https:\/\/example\.com\/a<\/span><\/button>/,
    );
    // Other schemes are text with the address shown beside it.
    expect(out).toContain(
      'bad<span class="md-plain-address"> (javascript:alert(1))</span>',
    );
    expect(out).toContain(
      'file<span class="md-plain-address"> (docs/a.md)</span>',
    );
    expect(out.match(/<button/g)).toHaveLength(1);
  });

  it("gives a code block a language label and a Copy button", () => {
    const out = html("```ts\nconst a = '<b>';\n```\n\n```\nplain");
    expect(out).toContain('<span class="md-code-language">ts</span>');
    expect(out).toContain('aria-label="Copy code"');
    expect(out).toContain("const a = &#x27;&lt;b&gt;&#x27;;");
    expect(out).toContain('<span class="md-code-language">Code</span>');
    expect(out).toContain('<pre tabindex="0" aria-label="ts block">');
  });

  it("renders lists, tasks, alerts and tables", () => {
    const out = html(
      "- [x] done\n- [ ] open\n\n3. three\n\n> [!TIP]\n> Try it.\n\n| a | b |\n|---|--:|\n| 1 | 2 |",
    );
    expect(out).toContain(
      '<input type="checkbox" disabled="" readOnly="" aria-label="Done" checked=""/>',
    );
    expect(out).toContain('aria-label="Not done"');
    expect(out).toContain('<ol start="3">');
    expect(out).toContain(
      '<blockquote class="md-alert md-alert-tip"><p class="md-alert-title">Tip</p>',
    );
    expect(out).toContain('<th scope="col" style="text-align:right">b</th>');
    expect(out).toContain('role="region" aria-label="Table" tabindex="0"');
  });
});
