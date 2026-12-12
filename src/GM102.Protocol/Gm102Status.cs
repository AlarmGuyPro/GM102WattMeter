namespace GM102.Protocol;

/// <summary>Meter face shown on the GM-102 display (field MT).</summary>
/// <remarks>The manual's protocol table lists only 0 and 1, but firmware 1.1.x and later
/// also has a full-screen Digital face; 2 is assumed for it until confirmed on hardware.</remarks>
public enum MeterType { Needle = 0, BarGraphs = 1, Digital = 2 }

/// <summary>Full-scale setting for a power meter (fields SF and SR).</summary>
/// <remarks>The actual wattage depends on <see cref="ScaleRange"/>: Low/Mid/High is
/// 20/200/2000 W on the standard range and 10/100/1000 W on the alternate range.</remarks>
public enum MeterScale { Low = 0, Mid = 1, High = 2 }

/// <summary>Which reading drives the analog (needle) meter (field PI).</summary>
public enum AnalogReading { Forward = 0, Reflected = 1 }

/// <summary>Power reading mode (field PT).</summary>
public enum PowerMode { Normal = 0, PeakHold = 1 }

/// <summary>Peak hold implementation (field HP).</summary>
public enum PeakHoldType { Hardware = 0, Firmware = 1 }

/// <summary>What wakes the meter from its screen saver (field DE).</summary>
public enum ScreenSaverWake { TouchOrPower = 0, TouchOnly = 1 }

/// <summary>Meter scale range (field MS). Read-only: it can only be changed at the meter.</summary>
public enum ScaleRange { Standard = 0, Alternate = 1 }

/// <summary>One decoded status string from the meter.</summary>
public sealed record Gm102Status(
    double ForwardWatts,
    double ReflectedWatts,
    MeterType MeterType,
    MeterScale ForwardScale,
    MeterScale ReflectedScale,
    AnalogReading AnalogReading,
    PowerMode PowerMode,
    PeakHoldType PeakHoldType,
    int PeakHoldTimeoutMs,
    int ScreenSaverSeconds,
    ScreenSaverWake ScreenSaverWake,
    ScaleRange ScaleRange)
{
    /// <summary>Standing wave ratio, or null when there is no forward power to measure.</summary>
    public double? Swr => SwrMath.Swr(ForwardWatts, ReflectedWatts);

    /// <summary>Return loss in dB, or null when it can't be computed.</summary>
    public double? ReturnLossDb => SwrMath.ReturnLossDb(ForwardWatts, ReflectedWatts);

    /// <summary>Power delivered to the load (forward minus reflected), never negative.</summary>
    public double NetWatts => Math.Max(0, ForwardWatts - ReflectedWatts);

    /// <summary>Full-scale watts for the forward meter.</summary>
    public int ForwardFullScaleWatts => FullScale(ForwardScale, ScaleRange);

    /// <summary>Full-scale watts for the reflected meter.</summary>
    public int ReflectedFullScaleWatts => FullScale(ReflectedScale, ScaleRange);

    public static int FullScale(MeterScale scale, ScaleRange range)
    {
        int baseWatts = scale switch
        {
            MeterScale.Low => 20,
            MeterScale.Mid => 200,
            _ => 2000,
        };
        return range == ScaleRange.Alternate ? baseWatts / 2 : baseWatts;
    }
}
