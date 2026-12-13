namespace GM102.Core;

/// <summary>
/// Compares version strings such as 0.9.0, 1.0.0-beta.2 and v1.0.0 by the
/// semantic versioning rules: a pre-release (-beta.1) comes before its release.
/// </summary>
public static class SemVer
{
    public static bool IsPrerelease(string version) => Core(version, out _).Contains('-');

    /// <summary>True when <paramref name="candidate"/> is a later version than <paramref name="current"/>.</summary>
    public static bool IsNewer(string candidate, string current) =>
        TryCompare(candidate, current, out int c) && c > 0;

    /// <summary>Compares two versions; false if either can't be read.</summary>
    public static bool TryCompare(string a, string b, out int result)
    {
        result = 0;
        if (!TryParse(a, out var na, out var pa) || !TryParse(b, out var nb, out var pb)) return false;
        for (int i = 0; i < 3; i++)
            if (na[i] != nb[i]) { result = na[i].CompareTo(nb[i]); return true; }
        // Same numbers: no pre-release tag beats any pre-release tag.
        if (pa.Length == 0 || pb.Length == 0) { result = pa.Length == pb.Length ? 0 : pa.Length == 0 ? 1 : -1; return true; }
        for (int i = 0; i < Math.Min(pa.Length, pb.Length); i++)
        {
            bool an = int.TryParse(pa[i], out int ai), bn = int.TryParse(pb[i], out int bi);
            int c = an && bn ? ai.CompareTo(bi)
                : an ? -1 // numeric identifiers sort before text ones
                : bn ? 1
                : string.CompareOrdinal(pa[i], pb[i]);
            if (c != 0) { result = Math.Sign(c); return true; }
        }
        result = pa.Length.CompareTo(pb.Length);
        return true;
    }

    private static string Core(string version, out string trimmed)
    {
        trimmed = version.Trim().TrimStart('v', 'V');
        int plus = trimmed.IndexOf('+'); // build metadata doesn't count
        if (plus >= 0) trimmed = trimmed[..plus];
        return trimmed;
    }

    private static bool TryParse(string version, out int[] numbers, out string[] prerelease)
    {
        numbers = [0, 0, 0];
        prerelease = [];
        string v = Core(version, out _);
        int dash = v.IndexOf('-');
        if (dash >= 0)
        {
            prerelease = v[(dash + 1)..].Split('.', StringSplitOptions.RemoveEmptyEntries);
            v = v[..dash];
        }
        string[] parts = v.Split('.');
        if (parts.Length is < 1 or > 4) return false;
        for (int i = 0; i < Math.Min(parts.Length, 3); i++)
            if (!int.TryParse(parts[i], out numbers[i]) || numbers[i] < 0) return false;
        return true;
    }
}
