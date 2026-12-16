using System.Text.RegularExpressions;

namespace ClaudeWeb.Services.Visualizations;

/// <summary>Reading a stored page in parts and changing one part of it (openspec
/// arch-viz-paged-read-patch, fleet task d01668dc). The arch's runtime refuses a tool result above
/// its token limit and the arch cannot open the file the result is spilled to, so a page must be
/// readable in slices that each fit, and editable without resending the whole page. Pure: text in,
/// text out — the store and the tools sit on top.</summary>
public static class VisualizationEdit
{
    /// <summary>The default slice a read returns, in characters. ~24k chars of HTML is well under
    /// the runtime's tool-result limit even after JSON escaping.</summary>
    public const int PageChars = 24_000;
    /// <summary>The largest slice a caller may ask for.</summary>
    public const int MaxPageChars = 32_000;
    /// <summary>The most outline entries a read returns (a page with more ids says so).</summary>
    public const int MaxOutline = 200;

    public sealed record Slice(int Offset, int Length, string Text, int? NextOffset);
    public sealed record Element(string Id, string Tag, int Offset, int Length);
    public sealed record PatchResult(bool Ok, string Error, string Content, int Replaced, int At);

    // ---- slices -----------------------------------------------------------------------------

    /// <summary>The slice [offset, offset+length) of <paramref name="content"/>, clamped to the
    /// content and to <see cref="MaxPageChars"/>, never splitting a surrogate pair. Within
    /// [<paramref name="floor"/>, <paramref name="ceiling"/>) when given (an element's range).</summary>
    public static Slice Page(string content, int? offset, int? length, int floor = 0, int? ceiling = null)
    {
        content ??= "";
        var end = Math.Clamp(ceiling ?? content.Length, 0, content.Length);
        var start = Math.Clamp(offset ?? floor, Math.Min(floor, end), end);
        var want = Math.Clamp(length ?? PageChars, 1, MaxPageChars);
        if (start > 0 && start < content.Length && char.IsLowSurrogate(content[start])) start--;
        var stop = Math.Min(end, start + want);
        if (stop < end && stop > start && char.IsHighSurrogate(content[stop - 1])) stop--;
        return new Slice(start, stop - start, content[start..stop], stop < end ? stop : null);
    }

    // ---- elements by id ---------------------------------------------------------------------

    private static readonly Regex OpenWithId = new(
        "<([a-zA-Z][\\w:-]*)\\b[^<>]*?\\sid\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')[^<>]*>", RegexOptions.Compiled);
    private static readonly Regex Masked = new(
        "<!--.*?-->|<script\\b[^>]*>.*?</script\\s*>|<style\\b[^>]*>.*?</style\\s*>", RegexOptions.Compiled | RegexOptions.Singleline | RegexOptions.IgnoreCase);
    private static readonly HashSet<string> Void = new(StringComparer.OrdinalIgnoreCase)
        { "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr" };

    /// <summary>Every element that carries an id, in document order, with its outer range. Ids
    /// inside comments, scripts and styles are text, not elements. An element whose closing tag
    /// cannot be found is left out.</summary>
    public static List<Element> Outline(string content)
    {
        content ??= "";
        var masked = Masked.Matches(content).Select(m => (m.Index, End: m.Index + m.Length)).ToList();
        bool Hidden(int at, bool allowOpening) => masked.Any(r => allowOpening ? at > r.Index && at < r.End : at >= r.Index && at < r.End);
        var list = new List<Element>();
        foreach (Match m in OpenWithId.Matches(content))
        {
            // A <script id> / <style id> opening tag starts a masked range itself — that is an element.
            if (Hidden(m.Index, allowOpening: true)) continue;
            var tag = m.Groups[1].Value;
            var id = m.Groups[2].Success ? m.Groups[2].Value : m.Groups[3].Value;
            if (id.Length == 0) continue;
            var end = CloseOf(content, tag, m, masked);
            if (end < 0) continue;
            list.Add(new Element(id, tag.ToLowerInvariant(), m.Index, end - m.Index));
        }
        return list;
    }

    private static int CloseOf(string content, string tag, Match open, List<(int Index, int End)> masked)
    {
        var afterOpen = open.Index + open.Length;
        if (Void.Contains(tag) || open.Value.EndsWith("/>", StringComparison.Ordinal)) return afterOpen;
        if (tag.Equals("script", StringComparison.OrdinalIgnoreCase) || tag.Equals("style", StringComparison.OrdinalIgnoreCase))
        {
            var own = masked.FirstOrDefault(r => r.Index == open.Index);
            return own.End > 0 ? own.End : -1;
        }
        var walker = new Regex("<(/?)" + Regex.Escape(tag) + "(?![\\w:-])[^<>]*>", RegexOptions.IgnoreCase);
        var depth = 1;
        for (var m = walker.Match(content, afterOpen); m.Success; m = m.NextMatch())
        {
            if (masked.Any(r => m.Index >= r.Index && m.Index < r.End)) continue;
            if (m.Groups[1].Length > 0) { if (--depth == 0) return m.Index + m.Length; }
            else if (!m.Value.EndsWith("/>", StringComparison.Ordinal)) depth++;
        }
        return -1;
    }

    /// <summary>The elements whose id is exactly <paramref name="id"/> (ids are case-sensitive).</summary>
    public static List<Element> Find(string content, string id) =>
        Outline(content).Where(e => string.Equals(e.Id, id, StringComparison.Ordinal)).ToList();

    // ---- patches ----------------------------------------------------------------------------

    /// <summary>Replace an exact text. It must occur exactly once unless <paramref name="all"/>;
    /// zero or several matches change nothing and say so.</summary>
    public static PatchResult ReplaceText(string content, string find, string replace, bool all)
    {
        content ??= "";
        if (string.IsNullOrEmpty(find)) return new PatchResult(false, "find is empty", content, 0, -1);
        var count = 0; var first = -1;
        for (var i = content.IndexOf(find, StringComparison.Ordinal); i >= 0; i = content.IndexOf(find, i + find.Length, StringComparison.Ordinal))
        { if (count++ == 0) first = i; }
        if (count == 0) return new PatchResult(false, "the text to find is not in the page — it must match exactly, character for character (whitespace and quotes included); read that part again and copy it", content, 0, -1);
        if (count > 1 && !all) return new PatchResult(false, $"the text to find occurs {count} times — make it longer so it is unique, or pass all=true to replace every occurrence", content, count, first);
        if (find == replace) return new PatchResult(false, "find and replace are the same text — nothing to change", content, 0, first);
        return new PatchResult(true, "", all ? content.Replace(find, replace, StringComparison.Ordinal) : content[..first] + replace + content[(first + find.Length)..], count, first);
    }

    /// <summary>Replace the whole element with this id (its opening tag through its closing tag)
    /// by <paramref name="html"/>. The id must name exactly one element.</summary>
    public static PatchResult ReplaceElement(string content, string id, string html)
    {
        content ??= "";
        var hits = Find(content, id ?? "");
        if (hits.Count == 0) return new PatchResult(false, $"no element with id=\"{id}\" in the page (ids are case-sensitive; read_visualization's outline lists them)", content, 0, -1);
        if (hits.Count > 1) return new PatchResult(false, $"{hits.Count} elements have id=\"{id}\" — use find/replace with a unique text instead", content, hits.Count, hits[0].Offset);
        var e = hits[0];
        var old = content.Substring(e.Offset, e.Length);
        if (old == html) return new PatchResult(false, "the element already is exactly that — nothing to change", content, 0, e.Offset);
        return new PatchResult(true, "", content[..e.Offset] + html + content[(e.Offset + e.Length)..], 1, e.Offset);
    }

    /// <summary>The text around a change, for the caller to check its edit without a second read.</summary>
    public static string Around(string content, int at, int changedLength, int margin = 160)
    {
        content ??= "";
        if (at < 0) return "";
        var s = Page(content, Math.Max(0, at - margin), Math.Min(MaxPageChars, Math.Max(1, changedLength) + 2 * margin));
        return s.Text;
    }
}
