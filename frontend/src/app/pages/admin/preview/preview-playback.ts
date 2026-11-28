import { Injectable } from '@angular/core';

/** Lets one demo of the preview play at a time: whatever starts playing stops the one before. */
@Injectable({ providedIn: 'root' })
export class PreviewPlayback {
  private stopActive: (() => void) | null = null;

  claim(stop: () => void = () => undefined): void {
    if (this.stopActive !== stop) {
      this.stopActive?.();
    }
    this.stopActive = stop;
  }

  /** True when `stop` was the active one. */
  release(stop: () => void): boolean {
    const active = this.stopActive === stop;
    if (active) {
      this.stopActive = null;
    }
    return active;
  }
}
