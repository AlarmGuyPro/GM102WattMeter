namespace GM102.Protocol;

/// <summary>Conversions between the meter's numeric codes and real units.</summary>
public static class Gm102Codes
{
    /// <summary>Firmware peak hold timeout: code 00..19 is 100..2000 ms in 100 ms steps.</summary>
    public static int PeakHoldCodeToMs(int code) => (Math.Clamp(code, 0, 19) + 1) * 100;

    public static int PeakHoldMsToCode(int ms)
    {
        if (ms < 100 || ms > 2000 || ms % 100 != 0)
            throw new ArgumentOutOfRangeException(nameof(ms), ms, "Peak hold timeout must be 100..2000 ms in 100 ms steps.");
        return ms / 100 - 1;
    }

    /// <summary>Screen saver timeout in seconds, 0 (off) to 15.</summary>
    public const int MaxScreenSaverSeconds = 15;
}
