// A numbered image sequence that only keeps the decoded pictures it needs (one 1920 × 1080 frame is 8 MB in memory).
window.FrameSequence = class {
  // behind / ahead: how many frames around the playhead stay decoded. every: coarse frames that always stay,
  // so a fast scroll has something close to show.
  constructor({ count, src, file, behind = 14, ahead = 14, every = 0, onload = () => {} }) {
    Object.assign(this, { count, src, file, behind, ahead, every, onload });
    this.bitmaps = Array(count);
    this.files = Array(count);
    this.center = -1;
    this.active = 0;
    this.busy = new Set();
    this.failed = new Set();
    this.size = matchMedia("(max-width: 700px)").matches ? { resizeWidth: 1280, resizeQuality: "medium" } : undefined;
  }

  keeps(i) {
    return this.center >= 0 && (i >= this.center - this.behind && i <= this.center + this.ahead
      || this.every > 0 && (i % this.every === 0 || i === this.count - 1));
  }

  async decode(i) {
    if (this.file) return createImageBitmap(await this.file(i), this.size);   // a Blob decodes off the main thread
    if (location.protocol === "file:") {
      const image = this.files[i] ??= Object.assign(new Image(), { src: this.src(i) });
      await image.decode();
      return createImageBitmap(image, this.size);
    }
    this.files[i] ??= fetch(this.src(i)).then(response => {
      if (!response.ok) throw new Error(response.status);
      return response.blob();
    });
    return createImageBitmap(await this.files[i], this.size);
  }

  seek(i) {
    if (i === this.center) return;
    this.center = i;
    this.bitmaps.forEach((bitmap, index) => {
      if (!bitmap || this.keeps(index)) return;
      bitmap.close();
      this.bitmaps[index] = undefined;
    });
    this.pump();
  }

  pump() {
    while (this.active < 5) {
      let next = -1;
      let best = Infinity;
      for (let i = 0; i < this.count; i++) {
        if (this.bitmaps[i] || this.busy.has(i) || this.failed.has(i) || !this.keeps(i)) continue;
        const distance = Math.abs(i - this.center);
        if (distance < best) [best, next] = [distance, i];
      }
      if (next < 0) return;
      this.busy.add(next);
      this.active++;
      this.decode(next).then(bitmap => {
        if (this.keeps(next)) this.bitmaps[next] = bitmap;
        else bitmap.close();
      }, () => { this.failed.add(next); }).then(() => {
        this.busy.delete(next);
        this.active--;
        this.onload(next);
        this.pump();
      });
    }
  }

  // The decoded frame closest to i, or -1.
  nearest(i) {
    for (let step = 0; step < this.count; step++) {
      if (this.bitmaps[i - step]) return i - step;
      if (this.bitmaps[i + step]) return i + step;
    }
    return -1;
  }

  release() {
    this.center = -1;
    this.bitmaps.forEach(bitmap => bitmap?.close());
    this.bitmaps = Array(this.count);
  }
};
