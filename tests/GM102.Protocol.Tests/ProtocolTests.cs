using System.Text;
using GM102.Protocol;

namespace GM102.Protocol.Tests;

public class ParserTests
{
    private const string Sample = "PF0100.0PR0004.0MT1SF1SR0PI0PT1HP1HT04SS10DE1MS0";

    [Fact]
    public void SampleIsFrameLength() => Assert.Equal(Gm102Parser.FrameLength, Sample.Length);

    [Fact]
    public void ParsesEveryField()
    {
        var s = Gm102Parser.Parse(Sample);
        Assert.Equal(100.0, s.ForwardWatts);
        Assert.Equal(4.0, s.ReflectedWatts);
        Assert.Equal(MeterType.BarGraphs, s.MeterType);
        Assert.Equal(MeterScale.Mid, s.ForwardScale);
        Assert.Equal(MeterScale.Low, s.ReflectedScale);
        Assert.Equal(AnalogReading.Forward, s.AnalogReading);
        Assert.Equal(PowerMode.PeakHold, s.PowerMode);
        Assert.Equal(PeakHoldType.Firmware, s.PeakHoldType);
        Assert.Equal(500, s.PeakHoldTimeoutMs);
        Assert.Equal(10, s.ScreenSaverSeconds);
        Assert.Equal(ScreenSaverWake.TouchOnly, s.ScreenSaverWake);
        Assert.Equal(ScaleRange.Standard, s.ScaleRange);
        Assert.Equal(200, s.ForwardFullScaleWatts);
        Assert.Equal(20, s.ReflectedFullScaleWatts);
    }

    [Fact]
    public void AcceptsSpacePaddedPowerAndLineEnding()
    {
        var s = Gm102Parser.Parse("PF  12.5PR   0.3MT0SF0SR0PI1PT0HP0HT00SS00DE0MS1\r\n");
        Assert.Equal(12.5, s.ForwardWatts);
        Assert.Equal(0.3, s.ReflectedWatts);
        Assert.Equal(ScaleRange.Alternate, s.ScaleRange);
        Assert.Equal(10, s.ForwardFullScaleWatts);
        Assert.Equal(100, s.PeakHoldTimeoutMs);
    }

    [Theory]
    [InlineData("PF0100.0PR0004.0MT3SF1SR0PI0PT1HP1HT04SS10DE1MS0")] // MT out of range
    [InlineData("PF0100.0PR0004.0MT1SF3SR0PI0PT1HP1HT04SS10DE1MS0")] // SF out of range
    [InlineData("PF0100.0PR0004.0MT1SF1SR0PI0PT1HP1HT20SS10DE1MS0")] // HT > 19
    [InlineData("PF0100.0PR0004.0MT1SF1SR0PI0PT1HP1HT04SS16DE1MS0")] // SS > 15
    [InlineData("PF01x0.0PR0004.0MT1SF1SR0PI0PT1HP1HT04SS10DE1MS0")] // bad number
    [InlineData("PX0100.0PR0004.0MT1SF1SR0PI0PT1HP1HT04SS10DE1MS0")] // bad tag
    [InlineData("PF0100.0PR0004.0MT1SF1SR0PI0PT1HP1HT04SS10DE1")]    // short
    [InlineData("")]
    public void RejectsBadFrames(string frame) => Assert.False(Gm102Parser.TryParse(frame, out _));

    [Fact]
    public void AcceptsDigitalFace() =>
        Assert.Equal(MeterType.Digital, Gm102Parser.Parse("PF0100.0PR0004.0MT2SF1SR0PI0PT1HP1HT04SS10DE1MS0").MeterType);

    [Fact]
    public void FormatterRoundTrips()
    {
        var s = Gm102Parser.Parse(Sample);
        Assert.Equal(Sample, Gm102Formatter.Format(s));
    }
}

public class FrameReaderTests
{
    private static readonly string A = "PF0100.0PR0004.0MT1SF1SR0PI0PT1HP1HT04SS10DE1MS0";
    private static readonly string B = "PF0050.0PR0000.0MT0SF1SR0PI0PT0HP0HT00SS00DE0MS0";

    [Theory]
    [InlineData("")]
    [InlineData("\r\n")]
    [InlineData("\n")]
    public void SplitsBackToBackFramesWithAnySeparator(string sep)
    {
        var r = new Gm102FrameReader();
        var got = r.Push(Encoding.ASCII.GetBytes(A + sep + B + sep));
        Assert.Equal([100.0, 50.0], got.Select(s => s.ForwardWatts));
    }

    [Fact]
    public void HandlesOneByteAtATimeAndStartupJunk()
    {
        var r = new Gm102FrameReader();
        var bytes = Encoding.ASCII.GetBytes("ESP-ROM:esp32s3\r\nMS0" + A + "\r\n" + B);
        var got = new List<Gm102Status>();
        foreach (byte b in bytes) got.AddRange(r.Push([b]));
        Assert.Equal(2, got.Count);
        Assert.True(r.DiscardedBytes > 0);
    }

    [Fact]
    public void SkipsFalseFrameStart()
    {
        var r = new Gm102FrameReader();
        var got = r.Push(Encoding.ASCII.GetBytes("PFgarbage" + A));
        Assert.Single(got);
    }

    [Fact]
    public void BufferStaysBoundedOnNoise()
    {
        var r = new Gm102FrameReader();
        for (int i = 0; i < 1000; i++) r.Push(Encoding.ASCII.GetBytes("PFPFPFPFPF xyz "));
        Assert.Single(r.Push(Encoding.ASCII.GetBytes("\r\n" + A)));
    }
}

public class CommandTests
{
    [Fact]
    public void ManualExamples()
    {
        Assert.Equal("MT1", Gm102Commands.MeterType(MeterType.BarGraphs));
        Assert.Equal("SF2", Gm102Commands.ForwardScale(MeterScale.High));
        Assert.Equal(new byte[] { 0x4D, 0x54, 0x31 }, Gm102Commands.Encode("MT1"));
        Assert.Equal(new byte[] { 0x53, 0x46, 0x32 }, Gm102Commands.Encode("SF2"));
    }

    [Fact]
    public void TwoDigitCommands()
    {
        Assert.Equal("HT00", Gm102Commands.PeakHoldTimeout(100));
        Assert.Equal("HT19", Gm102Commands.PeakHoldTimeout(2000));
        Assert.Equal("SS00", Gm102Commands.ScreenSaverTimeout(0));
        Assert.Equal("SS15", Gm102Commands.ScreenSaverTimeout(15));
        Assert.Throws<ArgumentOutOfRangeException>(() => Gm102Commands.PeakHoldTimeout(150));
        Assert.Throws<ArgumentOutOfRangeException>(() => Gm102Commands.ScreenSaverTimeout(16));
    }
}

public class TryBuildTests
{
    [Theory]
    [InlineData("MT", 1, "MT1")]
    [InlineData("SF", 2, "SF2")]
    [InlineData("HT", 2000, "HT19")]
    [InlineData("SS", 5, "SS05")]
    [InlineData("DE", 0, "DE0")]
    public void Builds(string tag, int value, string expected)
    {
        Assert.True(Gm102Commands.TryBuild(tag, value, out var cmd));
        Assert.Equal(expected, cmd);
    }

    [Theory]
    [InlineData("MS", 0)]  // read-only
    [InlineData("MT", 3)]
    [InlineData("SF", -1)]
    [InlineData("HT", 50)]
    [InlineData("XX", 0)]
    public void Rejects(string tag, int value) => Assert.False(Gm102Commands.TryBuild(tag, value, out _));
}

public class SwrTests
{
    [Theory]
    [InlineData(100, 0, 1.0)]
    [InlineData(100, 4, 1.5)]     // rho = 0.2
    [InlineData(100, 11.1111, 2.0)] // rho = 1/3
    public void Swr(double f, double r, double expected) =>
        Assert.Equal(expected, SwrMath.Swr(f, r)!.Value, 3);

    [Fact]
    public void NoForwardPowerMeansUnknown() => Assert.Null(SwrMath.Swr(0, 0));

    [Fact]
    public void TotalReflectionIsCapped() => Assert.Equal(SwrMath.MaxSwr, SwrMath.Swr(10, 10));

    [Fact]
    public void ReturnLoss() => Assert.Equal(20.0, SwrMath.ReturnLossDb(100, 1)!.Value, 6);
}
