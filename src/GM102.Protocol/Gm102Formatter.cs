using System.Globalization;
using System.Text;

namespace GM102.Protocol;

/// <summary>Writes a status string the way the meter sends it. Used by the simulator and tests.</summary>
public static class Gm102Formatter
{
    public static string Format(Gm102Status s)
    {
        var sb = new StringBuilder(Gm102Parser.FrameLength);
        sb.Append("PF").Append(Power(s.ForwardWatts));
        sb.Append("PR").Append(Power(s.ReflectedWatts));
        sb.Append("MT").Append((int)s.MeterType);
        sb.Append("SF").Append((int)s.ForwardScale);
        sb.Append("SR").Append((int)s.ReflectedScale);
        sb.Append("PI").Append((int)s.AnalogReading);
        sb.Append("PT").Append((int)s.PowerMode);
        sb.Append("HP").Append((int)s.PeakHoldType);
        sb.Append("HT").Append(Gm102Codes.PeakHoldMsToCode(s.PeakHoldTimeoutMs).ToString("00", CultureInfo.InvariantCulture));
        sb.Append("SS").Append(s.ScreenSaverSeconds.ToString("00", CultureInfo.InvariantCulture));
        sb.Append("DE").Append((int)s.ScreenSaverWake);
        sb.Append("MS").Append((int)s.ScaleRange);
        return sb.ToString();
    }

    private static string Power(double watts) =>
        Math.Clamp(watts, 0, 9999.9).ToString("0000.0", CultureInfo.InvariantCulture);
}
