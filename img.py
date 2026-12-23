"""Writes a .img file the way MapleStory v83 keeps them: only the names in it are encrypted (GMS), pictures are zlib."""
import struct
import zlib

# What AES makes of the GMS v83 key and IV (4D 23 C7 2B). Always the same, and every name starts at its beginning.
KEY = bytes.fromhex("""
96ae3fa448fadd904676056197ce78682ba0448fc1567e32fce1f5b31414c522f5c3682e9dc34a0bfafe6845538afb5d094f59fce911129bd90ff2e862693b76
47881075ace396d7db1279cd59e4e00ceca1fcd2b23cbc4a5b9d6ba9862928820b435940dae7e59395df0002eb8abe0cf110aa5b679490f4f5cee8e161091109
50e2544c05499788f8f0af154a6ce00e5ec0cdab5220a82e50640a1a003e9ee96ad019b5e18ed231a543a22886f5c67dec21b934a30f11e20a055bb6950d0d5d
bca8827e91fe2fe8ceee97de35d9954264617fabfbff56b6ffbf889aa291ff027bd02a56630c51282db7aeb116502542957eed9fdc8917a10b3b0b39189b1426""")


def number(n):
    return struct.pack("<b", n) if -128 < n < 128 else struct.pack("<bi", -128, n)


def text(s):
    if s.isascii():
        if len(s) > 127:
            raise ValueError("This name is too long.")
        return struct.pack("<b", -len(s)) + bytes(c ^ k ^ (0xAA + i & 0xFF) for i, (c, k) in enumerate(zip(s.encode(), KEY)))
    raw = s.encode("utf-16-le")
    if len(raw) > 252:
        raise ValueError("This name is too long.")
    return bytes([len(raw) // 2]) + b"".join(struct.pack("<H", (raw[i] | raw[i + 1] << 8) ^ (KEY[i] | KEY[i + 1] << 8) ^ (0xAAAA + i // 2)) for i in range(0, len(raw), 2))


def thing(kind, data):
    return b"\x73" + text(kind) + data


def folder(items):
    return b"\0\0" + number(len(items)) + b"".join(b"\0" + text(name) + b"\x09" + struct.pack("<i", len(data)) + data for name, data in items)


def canvas(im, origin):
    pixels = zlib.compress(im.convert("RGBA").tobytes("raw", "BGRA"))
    return thing("Canvas", b"\0\x01" + folder([("origin", thing("Shape2D#Vector2D", number(origin[0]) + number(origin[1])))])
                 + number(im.width) + number(im.height) + number(2) + b"\0" + bytes(4) + struct.pack("<i", len(pixels) + 1) + b"\0" + pixels)  # 2 = 8 bits per color


def write(tree):
    """tree: {name: another tree, or (picture, origin)} -> the bytes of a .img"""
    return thing("Property", folder([(k, write(v) if isinstance(v, dict) else canvas(*v)) for k, v in tree.items()]))
