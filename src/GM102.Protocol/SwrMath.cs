namespace GM102.Protocol;

public static class SwrMath
{
    /// <summary>Below this forward power the SWR is reported as unknown rather than noise.</summary>
    public const double MinForwardWatts = 0.1;

    /// <summary>Largest SWR reported; a reflection coefficient of 1 is shown as this.</summary>
    public const double MaxSwr = 99.9;

    public static double? Swr(double forwardWatts, double reflectedWatts)
    {
        double? rho = ReflectionCoefficient(forwardWatts, reflectedWatts);
        if (rho is null) return null;
        if (rho.Value >= 1) return MaxSwr;
        return Math.Min(MaxSwr, (1 + rho.Value) / (1 - rho.Value));
    }

    public static double? ReturnLossDb(double forwardWatts, double reflectedWatts)
    {
        if (forwardWatts < MinForwardWatts || reflectedWatts <= 0) return null;
        return 10 * Math.Log10(forwardWatts / reflectedWatts);
    }

    public static double? ReflectionCoefficient(double forwardWatts, double reflectedWatts)
    {
        if (double.IsNaN(forwardWatts) || double.IsNaN(reflectedWatts)) return null;
        if (forwardWatts < MinForwardWatts) return null;
        double ratio = Math.Max(0, reflectedWatts) / forwardWatts;
        return Math.Sqrt(ratio);
    }
}
