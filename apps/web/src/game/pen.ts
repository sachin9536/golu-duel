/**
 * A tiny drawing adapter: draws in "design units" onto a Graphics object, multiplying by a
 * supersampling factor and shifting by an origin, so textures generated from the drawing stay crisp
 * when the arena is scaled up. Structurally typed so it can be unit-tested without Phaser.
 */
export interface PenTarget {
  fillStyle: (color: number, alpha?: number) => unknown;
  lineStyle: (width: number, color: number, alpha?: number) => unknown;
  fillCircle: (x: number, y: number, r: number) => unknown;
  strokeCircle: (x: number, y: number, r: number) => unknown;
  fillEllipse: (x: number, y: number, w: number, h: number) => unknown;
  fillRect: (x: number, y: number, w: number, h: number) => unknown;
  fillRoundedRect: (x: number, y: number, w: number, h: number, r: number) => unknown;
  strokeRoundedRect: (x: number, y: number, w: number, h: number, r: number) => unknown;
  fillTriangle: (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => unknown;
  lineBetween: (x1: number, y1: number, x2: number, y2: number) => unknown;
  beginPath: () => unknown;
  closePath: () => unknown;
  moveTo: (x: number, y: number) => unknown;
  lineTo: (x: number, y: number) => unknown;
  arc: (x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean) => unknown;
  fillPath: () => unknown;
  strokePath: () => unknown;
}

export type Pt = readonly [number, number];

export class Pen {
  constructor(
    private readonly g: PenTarget,
    private readonly s = 1,
    private readonly ox = 0,
    private readonly oy = 0,
  ) {}

  private x(v: number): number {
    return (v - this.ox) * this.s;
  }
  private y(v: number): number {
    return (v - this.oy) * this.s;
  }

  fill(color: number, alpha = 1): this {
    this.g.fillStyle(color, alpha);
    return this;
  }
  line(width: number, color: number, alpha = 1): this {
    this.g.lineStyle(width * this.s, color, alpha);
    return this;
  }
  circle(x: number, y: number, r: number): this {
    this.g.fillCircle(this.x(x), this.y(y), r * this.s);
    return this;
  }
  ring(x: number, y: number, r: number): this {
    this.g.strokeCircle(this.x(x), this.y(y), r * this.s);
    return this;
  }
  ellipse(x: number, y: number, w: number, h: number): this {
    this.g.fillEllipse(this.x(x), this.y(y), w * this.s, h * this.s);
    return this;
  }
  rect(x: number, y: number, w: number, h: number): this {
    this.g.fillRect(this.x(x), this.y(y), w * this.s, h * this.s);
    return this;
  }
  rrect(x: number, y: number, w: number, h: number, r: number): this {
    this.g.fillRoundedRect(this.x(x), this.y(y), w * this.s, h * this.s, r * this.s);
    return this;
  }
  rrectStroke(x: number, y: number, w: number, h: number, r: number): this {
    this.g.strokeRoundedRect(this.x(x), this.y(y), w * this.s, h * this.s, r * this.s);
    return this;
  }
  tri(a: Pt, b: Pt, c: Pt): this {
    this.g.fillTriangle(
      this.x(a[0]),
      this.y(a[1]),
      this.x(b[0]),
      this.y(b[1]),
      this.x(c[0]),
      this.y(c[1]),
    );
    return this;
  }
  seg(a: Pt, b: Pt): this {
    this.g.lineBetween(this.x(a[0]), this.y(a[1]), this.x(b[0]), this.y(b[1]));
    return this;
  }
  /** Filled polygon. */
  poly(points: readonly Pt[]): this {
    this.path(points, true, true);
    return this;
  }
  /** Stroked polyline (optionally closed). */
  stroke(points: readonly Pt[], closed = false): this {
    this.path(points, closed, false);
    return this;
  }
  arcStroke(x: number, y: number, r: number, a0: number, a1: number): this {
    this.g.beginPath();
    this.g.arc(this.x(x), this.y(y), r * this.s, a0, a1, false);
    this.g.strokePath();
    return this;
  }

  private path(points: readonly Pt[], close: boolean, fill: boolean): void {
    const first = points[0];
    if (!first) return;
    this.g.beginPath();
    this.g.moveTo(this.x(first[0]), this.y(first[1]));
    for (let i = 1; i < points.length; i += 1) {
      const p = points[i];
      if (p) this.g.lineTo(this.x(p[0]), this.y(p[1]));
    }
    if (close) this.g.closePath();
    if (fill) this.g.fillPath();
    else this.g.strokePath();
  }
}
