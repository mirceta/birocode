using System.Text;
using System.Text.Json.Nodes;

namespace ClaudeWeb.Services.Ideas;

/// <summary>
/// The arch-readable form of an elaborate idea (openspec elaborate-ideas, D3): renders
/// the editor's ProseMirror JSON to plain markdown on the server, so what the arch reads
/// is always the stored document and never a client-supplied rendering. Covers what the
/// Document pane can produce: headings, paragraphs, bold / italic / strike / inline code,
/// links, bullet and ordered lists (nested), code blocks, blockquotes, horizontal rules,
/// hard breaks, images (data URLs elided to <c>[image]</c>). Unknown nodes fall back to
/// their text content, so a new editor extension degrades to plain text rather than to
/// nothing. Also the whiteboard summary: shape counts by type plus the text labels.
/// </summary>
public static class ElaborateMarkdown
{
    public static string Render(JsonNode? doc)
    {
        if (doc is not JsonObject root) return "";
        var sb = new StringBuilder();
        RenderBlocks(root["content"] as JsonArray, sb, "", 0);
        return sb.ToString().TrimEnd() + (sb.Length > 0 ? "\n" : "");
    }

    /// <summary>The list excerpt: the first <paramref name="max"/> chars of the rendering with
    /// markdown punctuation stripped, on one line.</summary>
    public static string Excerpt(string markdown, int max = 160)
    {
        var text = new StringBuilder();
        foreach (var raw in markdown.Replace("\r", "").Split('\n'))
        {
            var line = raw.Trim();
            if (line.Length == 0 || line == "---" || line.StartsWith("```")) continue;
            line = line.TrimStart('#', ' ', '>', '-', '*', '+');
            // "1. item" → "item"
            var i = 0; while (i < line.Length && char.IsDigit(line[i])) i++;
            if (i > 0 && i < line.Length && line[i] == '.' ) line = line[(i + 1)..].TrimStart();
            line = System.Text.RegularExpressions.Regex.Replace(line, @"!?\[([^\]]*)\]\([^)]*\)", "$1");   // links / images → their text
            line = line.Replace("**", "").Replace("~~", "").Replace("`", "").Replace("*", "");
            if (text.Length > 0) text.Append(' ');
            text.Append(line);
            if (text.Length >= max) break;
        }
        var s = text.ToString().Trim();
        return s.Length <= max ? s : s[..(max - 1)].TrimEnd() + "…";
    }

    /// <summary>Shape counts by type and the text labels of a whiteboard scene.</summary>
    public static (int Shapes, Dictionary<string, int> ByType, List<string> Labels) SceneSummary(JsonNode? scene)
    {
        var byType = new Dictionary<string, int>(StringComparer.Ordinal);
        var labels = new List<string>();
        var shapes = (scene as JsonObject)?["shapes"] as JsonArray;
        if (shapes is null) return (0, byType, labels);
        var n = 0;
        foreach (var s in shapes.OfType<JsonObject>())
        {
            n++;
            var type = (string?)s["type"] ?? "shape";
            byType[type] = byType.GetValueOrDefault(type) + 1;
            if (type == "text" && (string?)s["text"] is { Length: > 0 } label) labels.Add(label.Trim());
        }
        return (n, byType, labels);
    }

    /// <summary>One line about the whiteboard, for the arch's reading.</summary>
    public static string SceneText(JsonNode? scene)
    {
        var (n, byType, labels) = SceneSummary(scene);
        if (n == 0) return "Whiteboard: empty.";
        var parts = byType.OrderByDescending(kv => kv.Value).Select(kv => $"{kv.Value} {kv.Key}");
        var s = $"Whiteboard: {n} shape(s) ({string.Join(", ", parts)})";
        if (labels.Count > 0) s += $"; labels: {string.Join(" · ", labels.Select(l => '"' + l + '"'))}";
        return s + ".";
    }

    // ---- rendering -------------------------------------------------------------------------

    private static void RenderBlocks(JsonArray? blocks, StringBuilder sb, string indent, int depth)
    {
        if (blocks is null) return;
        foreach (var node in blocks.OfType<JsonObject>()) RenderBlock(node, sb, indent, depth);
    }

    private static void RenderBlock(JsonObject node, StringBuilder sb, string indent, int depth)
    {
        var type = (string?)node["type"] ?? "";
        var content = node["content"] as JsonArray;
        switch (type)
        {
            case "heading":
            {
                var level = Math.Clamp((int?)node["attrs"]?["level"] ?? 1, 1, 6);
                sb.Append(indent).Append(new string('#', level)).Append(' ').Append(Inline(content)).Append("\n\n");
                break;
            }
            case "paragraph":
                sb.Append(indent).Append(Inline(content)).Append("\n\n");
                break;
            case "bulletList":
                RenderList(content, sb, indent, depth, null);
                break;
            case "orderedList":
                RenderList(content, sb, indent, depth, (int?)node["attrs"]?["start"] ?? 1);
                break;
            case "codeBlock":
            {
                var lang = (string?)node["attrs"]?["language"] ?? "";
                sb.Append(indent).Append("```").Append(lang).Append('\n');
                foreach (var line in Inline(content, raw: true).Split('\n')) sb.Append(indent).Append(line).Append('\n');
                sb.Append(indent).Append("```\n\n");
                break;
            }
            case "blockquote":
            {
                var inner = new StringBuilder();
                RenderBlocks(content, inner, "", depth + 1);
                foreach (var line in inner.ToString().TrimEnd().Split('\n')) sb.Append(indent).Append("> ").Append(line).Append('\n');
                sb.Append('\n');
                break;
            }
            case "horizontalRule":
                sb.Append(indent).Append("---\n\n");
                break;
            case "image":
                sb.Append(indent).Append(ImageMd(node)).Append("\n\n");
                break;
            case "hardBreak":
                sb.Append('\n');
                break;
            default:
                // Unknown block: its blocks if it has any, else its inline text.
                if (content is not null && content.OfType<JsonObject>().Any(c => (string?)c["type"] is "paragraph" or "heading" or "bulletList" or "orderedList" or "codeBlock" or "blockquote"))
                    RenderBlocks(content, sb, indent, depth);
                else
                {
                    var t = Inline(content);
                    if (t.Length > 0) sb.Append(indent).Append(t).Append("\n\n");
                }
                break;
        }
    }

    private static void RenderList(JsonArray? items, StringBuilder sb, string indent, int depth, int? start)
    {
        if (items is null) return;
        var n = start ?? 0;
        foreach (var item in items.OfType<JsonObject>())
        {
            var marker = start is null ? "- " : $"{n++}. ";
            var inner = new StringBuilder();
            RenderBlocks(item["content"] as JsonArray, inner, "", depth + 1);
            var lines = inner.ToString().TrimEnd().Split('\n');
            var childIndent = indent + new string(' ', marker.Length);
            for (var i = 0; i < lines.Length; i++)
            {
                if (i == 0) sb.Append(indent).Append(marker).Append(lines[i]).Append('\n');
                else if (lines[i].Length == 0) continue; // paragraphs inside an item: one line each
                else sb.Append(childIndent).Append(lines[i]).Append('\n');
            }
        }
        if (depth == 0) sb.Append('\n');
    }

    private static string Inline(JsonArray? content, bool raw = false)
    {
        if (content is null) return "";
        var sb = new StringBuilder();
        foreach (var node in content.OfType<JsonObject>())
        {
            var type = (string?)node["type"] ?? "";
            switch (type)
            {
                case "text":
                {
                    var text = (string?)node["text"] ?? "";
                    if (raw) { sb.Append(text); break; }
                    var marks = node["marks"] as JsonArray;
                    string? href = null;
                    var bold = false; var italic = false; var strike = false; var code = false;
                    if (marks is not null)
                        foreach (var m in marks.OfType<JsonObject>())
                            switch ((string?)m["type"])
                            {
                                case "bold": bold = true; break;
                                case "italic": italic = true; break;
                                case "strike": strike = true; break;
                                case "code": code = true; break;
                                case "link": href = (string?)m["attrs"]?["href"]; break;
                            }
                    var t = text;
                    if (code) t = "`" + t + "`";
                    else
                    {
                        if (bold) t = "**" + t + "**";
                        if (italic) t = "*" + t + "*";
                        if (strike) t = "~~" + t + "~~";
                    }
                    if (!string.IsNullOrEmpty(href)) t = $"[{t}]({href})";
                    sb.Append(t);
                    break;
                }
                case "hardBreak":
                    sb.Append(raw ? "\n" : "  \n");
                    break;
                case "image":
                    sb.Append(ImageMd(node));
                    break;
                default:
                    sb.Append(Inline(node["content"] as JsonArray, raw));
                    break;
            }
        }
        return sb.ToString();
    }

    private static string ImageMd(JsonObject node)
    {
        var src = (string?)node["attrs"]?["src"] ?? "";
        var alt = (string?)node["attrs"]?["alt"] ?? "image";
        if (src.StartsWith("data:", StringComparison.OrdinalIgnoreCase) || src.Length == 0) return "[image]";
        return $"![{alt}]({src})";
    }
}
