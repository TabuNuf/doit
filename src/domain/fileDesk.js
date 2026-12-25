// FileDesk: what may be done with one file of a docs folder or the media library. A file is named as
// {area: "docs" | "media", project, path}. The kind is judged on the real path, so a link cannot pass as something else.
//
// The opener it is given provides real(path) -> path, open(path) and reveal(path).

import { MediaError, fileKind } from "./media.js";

export class FileDesk {
  constructor(docs, library, opener) {
    this.docs = docs;
    this.library = library;
    this.opener = opener;
  }

  /** The file's real path on disk and its kind; throws when it may not be used or is not there. */
  resolve({ area, project, path } = {}) {
    if (area !== "docs" && area !== "media") throw new MediaError(`No such place for files: ${area}`);
    const found = area === "docs" ? this.docs.locate(project, path) : this.library.locate(project, path);
    const file = this.opener.real(found);
    return { file, kind: fileKind(file) };
  }

  /** Opens an HTML file in the browser. Any other file could be a program, so it is refused. */
  async open(ref) {
    const { file, kind } = this.resolve(ref);
    if (kind !== "html") throw new MediaError("Only an HTML file can be opened; show this one in Finder");
    await this.opener.open(file);
  }

  async reveal(ref) { await this.opener.reveal(this.resolve(ref).file); }
}
