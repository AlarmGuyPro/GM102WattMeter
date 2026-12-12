using System.Text;

namespace GM102.Protocol;

/// <summary>
/// Turns the raw serial byte stream into status frames. Bytes may arrive in any
/// chunking, with or without CR/LF between frames, and with junk at startup.
/// </summary>
public sealed class Gm102FrameReader
{
    private const int MaxBuffer = 4 * Gm102Parser.FrameLength;
    private readonly StringBuilder _buffer = new();

    /// <summary>The text of the last frame that parsed, for diagnostics.</summary>
    public string? LastFrame { get; private set; }

    /// <summary>Count of bytes thrown away because they weren't part of a valid frame.</summary>
    public long DiscardedBytes { get; private set; }

    /// <summary>Adds received bytes and returns every complete status found.</summary>
    public IReadOnlyList<Gm102Status> Push(ReadOnlySpan<byte> bytes)
    {
        foreach (byte b in bytes)
        {
            // Line endings and other control bytes are separators, never data.
            if (b < 0x20 || b > 0x7E) continue;
            _buffer.Append((char)b);
        }

        var found = new List<Gm102Status>();
        while (true)
        {
            int start = IndexOfFrameStart();
            if (start < 0)
            {
                // Keep a trailing 'P' in case it's the start of the next "PF".
                int keep = _buffer.Length > 0 && _buffer[^1] == 'P' ? 1 : 0;
                Discard(_buffer.Length - keep);
                break;
            }
            Discard(start);
            if (_buffer.Length < Gm102Parser.FrameLength) break;

            string candidate = _buffer.ToString(0, Gm102Parser.FrameLength);
            if (Gm102Parser.TryParse(candidate, out var status))
            {
                found.Add(status);
                LastFrame = candidate;
                _buffer.Remove(0, Gm102Parser.FrameLength);
            }
            else
            {
                Discard(1); // not a real frame start; look for the next one
            }
        }

        if (_buffer.Length > MaxBuffer) Discard(_buffer.Length - Gm102Parser.FrameLength);
        return found;
    }

    public void Reset() => _buffer.Clear();

    private int IndexOfFrameStart()
    {
        for (int i = 0; i + 1 < _buffer.Length; i++)
            if (_buffer[i] == 'P' && _buffer[i + 1] == 'F') return i;
        return -1;
    }

    private void Discard(int count)
    {
        if (count <= 0) return;
        _buffer.Remove(0, count);
        DiscardedBytes += count;
    }
}
