using System.Diagnostics.CodeAnalysis;
using System.Globalization;

namespace GM102.Protocol;

/// <summary>
/// Decodes the GM-102 status string (manual rev 1.6, page 11):
/// <c>PFxxxx.xPRyyyy.yMTaSFbSRcPIdPTeHPfHTggSShhDEiMSj</c>.
/// </summary>
/// <remarks>
/// The manual doesn't say what separates one string from the next, so the parser
/// never relies on a terminator: each field is found by its two-letter tag and
/// fixed width. A frame is always <see cref="FrameLength"/> characters long.
/// </remarks>
public static class Gm102Parser
{
    /// <summary>Length of one status string, without any line ending.</summary>
    public const int FrameLength = 48;

    /// <summary>The tags in the order they appear, with each value's width.</summary>
    internal static readonly (string Tag, int Width)[] Layout =
    [
        ("PF", 6), ("PR", 6), ("MT", 1), ("SF", 1), ("SR", 1), ("PI", 1),
        ("PT", 1), ("HP", 1), ("HT", 2), ("SS", 2), ("DE", 1), ("MS", 1),
    ];

    public static bool TryParse(ReadOnlySpan<char> frame, [NotNullWhen(true)] out Gm102Status? status)
    {
        status = null;
        frame = frame.Trim();
        if (frame.Length != FrameLength) return false;

        Span<int> starts = stackalloc int[Layout.Length];
        int pos = 0;
        for (int i = 0; i < Layout.Length; i++)
        {
            var (tag, width) = Layout[i];
            if (frame[pos] != tag[0] || frame[pos + 1] != tag[1]) return false;
            starts[i] = pos + 2;
            pos += 2 + width;
        }

        if (!TryPower(frame.Slice(starts[0], 6), out double fwd)) return false;
        if (!TryPower(frame.Slice(starts[1], 6), out double refl)) return false;

        if (!TryDigit(frame[starts[2]], 1, out int mt)) return false;
        if (!TryDigit(frame[starts[3]], 2, out int sf)) return false;
        if (!TryDigit(frame[starts[4]], 2, out int sr)) return false;
        if (!TryDigit(frame[starts[5]], 1, out int pi)) return false;
        if (!TryDigit(frame[starts[6]], 1, out int pt)) return false;
        if (!TryDigit(frame[starts[7]], 1, out int hp)) return false;
        if (!TryTwoDigits(frame.Slice(starts[8], 2), 19, out int ht)) return false;
        if (!TryTwoDigits(frame.Slice(starts[9], 2), 15, out int ss)) return false;
        if (!TryDigit(frame[starts[10]], 1, out int de)) return false;
        if (!TryDigit(frame[starts[11]], 1, out int ms)) return false;

        status = new Gm102Status(
            ForwardWatts: fwd,
            ReflectedWatts: refl,
            MeterType: (MeterType)mt,
            ForwardScale: (MeterScale)sf,
            ReflectedScale: (MeterScale)sr,
            AnalogReading: (AnalogReading)pi,
            PowerMode: (PowerMode)pt,
            PeakHoldType: (PeakHoldType)hp,
            PeakHoldTimeoutMs: Gm102Codes.PeakHoldCodeToMs(ht),
            ScreenSaverSeconds: ss,
            ScreenSaverWake: (ScreenSaverWake)de,
            ScaleRange: (ScaleRange)ms);
        return true;
    }

    public static Gm102Status Parse(string frame) =>
        TryParse(frame, out var s) ? s : throw new FormatException($"Not a GM-102 status string: '{frame}'");

    private static bool TryPower(ReadOnlySpan<char> s, out double watts) =>
        double.TryParse(s.Trim(), NumberStyles.AllowDecimalPoint | NumberStyles.AllowLeadingWhite,
            CultureInfo.InvariantCulture, out watts) && watts >= 0;

    private static bool TryDigit(char c, int max, out int value)
    {
        value = c - '0';
        return value >= 0 && value <= max;
    }

    private static bool TryTwoDigits(ReadOnlySpan<char> s, int max, out int value)
    {
        value = 0;
        if (!TryDigit(s[0], 9, out int tens) || !TryDigit(s[1], 9, out int ones)) return false;
        value = tens * 10 + ones;
        return value <= max;
    }
}
