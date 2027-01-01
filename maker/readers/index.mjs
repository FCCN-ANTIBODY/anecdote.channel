// The readers, one file each. A reader writes its own lines and no one else's:
//   { name, v, of, read }   of: "file" reads the bytes, "image" the picture, "key" asks a model with the holder's key
// A number goes up when a reader would now say something else. Adding a reader leaves every other reader's lines alone.
import { file } from "./file.mjs";
import { exif } from "./exif.mjs";
import { qr } from "./qr.mjs";
import { bars } from "./bars.mjs";
import { color } from "./color.mjs";
import { haiku, sonnet } from "./model.mjs";

export const READERS = [file, exif, qr, bars, color, haiku, sonnet];

/** What a photo in hand has still to be read for. With only the copy this device kept, just what was never read at all. */
export const due = (rec, of, kept) => READERS.filter((r) => of.includes(r.of) && (kept ? !rec.readers[r.name] : rec.readers[r.name]?.v !== r.v));

/** The next model worth asking: each is asked once about a photo, the smallest first. */
export const next = (rec) => due(rec, ["key"])[0];
