using System.Text;

namespace GM102.Protocol;

/// <summary>
/// Builds the commands that change a meter setting: a two-letter tag followed by
/// the value, for example <c>MT1</c> (bar graphs) or <c>SF2</c> (forward 2000 W).
/// </summary>
/// <remarks>
/// The manual gives no terminator, so none is added; if hardware testing shows the
/// meter wants one, it belongs in <see cref="Encode"/> only. The scale range (MS)
/// can't be set remotely. The manual's "first eight parameters" wording predates the
/// DE field; <see cref="ScreenSaverWake(ScreenSaverWake)"/> still needs confirming on hardware.
/// </remarks>
public static class Gm102Commands
{
    public static string MeterType(MeterType value) => Digit("MT", (int)value);
    public static string ForwardScale(MeterScale value) => Digit("SF", (int)value);
    public static string ReflectedScale(MeterScale value) => Digit("SR", (int)value);
    public static string AnalogReading(AnalogReading value) => Digit("PI", (int)value);
    public static string PowerMode(PowerMode value) => Digit("PT", (int)value);
    public static string PeakHoldType(PeakHoldType value) => Digit("HP", (int)value);

    public static string PeakHoldTimeout(int milliseconds) =>
        "HT" + Gm102Codes.PeakHoldMsToCode(milliseconds).ToString("00");

    public static string ScreenSaverTimeout(int seconds)
    {
        if (seconds < 0 || seconds > Gm102Codes.MaxScreenSaverSeconds)
            throw new ArgumentOutOfRangeException(nameof(seconds), seconds, "Screen saver timeout must be 0..15 s.");
        return "SS" + seconds.ToString("00");
    }

    public static string ScreenSaverWake(ScreenSaverWake value) => Digit("DE", (int)value);

    /// <summary>Tags of the settings that can be changed remotely (everything except MS).</summary>
    public static readonly IReadOnlyList<string> WritableTags = ["MT", "SF", "SR", "PI", "PT", "HP", "HT", "SS", "DE"];

    /// <summary>
    /// Builds a command from a tag and a value in the meter's own units: the code for
    /// one-digit settings, milliseconds for HT and seconds for SS. Returns false when
    /// the tag isn't writable or the value is out of range.
    /// </summary>
    public static bool TryBuild(string tag, int value, [System.Diagnostics.CodeAnalysis.NotNullWhen(true)] out string? command)
    {
        command = null;
        int max = tag switch
        {
            "MT" or "PI" or "PT" or "HP" or "DE" => 1,
            "SF" or "SR" => 2,
            _ => -1,
        };
        try
        {
            command = tag switch
            {
                "HT" => PeakHoldTimeout(value),
                "SS" => ScreenSaverTimeout(value),
                _ when max >= 0 && value >= 0 && value <= max => Digit(tag, value),
                _ => null,
            };
        }
        catch (ArgumentOutOfRangeException) { command = null; }
        return command is not null;
    }

    /// <summary>The bytes to write to the serial port for a command.</summary>
    public static byte[] Encode(string command) => Encoding.ASCII.GetBytes(command);

    private static string Digit(string tag, int value) => tag + (char)('0' + value);
}
