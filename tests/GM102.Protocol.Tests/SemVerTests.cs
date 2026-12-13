using GM102.Core;
using Xunit;

namespace GM102.Protocol.Tests;

public class SemVerTests
{
    [Theory]
    [InlineData("0.2.1", "0.2.0", true)]
    [InlineData("v1.0.0", "0.9.0", true)]
    [InlineData("1.0.0", "1.0.0", false)]
    [InlineData("0.9.0", "1.0.0", false)]
    [InlineData("1.0.0", "1.0.0-beta.3", true)]       // the release follows its betas
    [InlineData("1.0.0-beta.3", "1.0.0", false)]
    [InlineData("0.9.0-beta.2", "0.9.0-beta.1", true)]
    [InlineData("0.9.0-beta.10", "0.9.0-beta.9", true)] // numeric, not text, order
    [InlineData("0.9.0-beta.1", "0.9.0-beta.1", false)]
    [InlineData("0.9.0-rc.1", "0.9.0-beta.4", true)]
    [InlineData("0.9.0-beta.1", "0.2.1", true)]
    [InlineData("1.0.0+abc", "1.0.0", false)]           // build metadata is ignored
    [InlineData("1.2", "1.1.9", true)]
    [InlineData("nonsense", "1.0.0", false)]
    [InlineData("1.0.0", "nonsense", false)]
    public void IsNewer(string candidate, string current, bool expected) =>
        Assert.Equal(expected, SemVer.IsNewer(candidate, current));

    [Theory]
    [InlineData("0.9.0-beta.1", true)]
    [InlineData("v0.9.0-rc.1+sha", true)]
    [InlineData("1.0.0", false)]
    [InlineData("1.0.0+build-7", false)]
    public void IsPrerelease(string version, bool expected) =>
        Assert.Equal(expected, SemVer.IsPrerelease(version));
}
