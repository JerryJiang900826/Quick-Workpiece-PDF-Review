import { BoundingBox2D, VectorCenterlineAnalysis } from '../shared/auditTypes';

interface Segment2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface Circle2D {
  cx: number;
  cy: number;
  r: number;
  nx: number;
  ny: number;
}

interface TextBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function mulMatrix(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function transformPt(m: number[], x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/**
 * Checks if a hole at (cx, cy, r) has a rotated orthogonal crosshair (e.g. holes on angled flanges or PCD).
 */
function hasRotatedCrosshair(cx: number, cy: number, r: number, segs: Segment2D[]): boolean {
  const tol = Math.max(0.9, r * 0.25);
  const reach = Math.max(r * 3.0, 18);
  const candidateAngles: Array<{ angle: number; pos: boolean; neg: boolean }> = [];

  for (const s of segs) {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) continue;

    // Skip axis-aligned (handled by main 4-arm check)
    if (Math.abs(dx) <= 0.6 || Math.abs(dy) <= 0.6) continue;

    // Distance from hole center to infinite line of segment
    const ux = dx / len;
    const uy = dy / len;
    const perpDist = Math.abs((cx - s.x1) * -uy + (cy - s.y1) * ux);
    if (perpDist > tol) continue;

    // Signed projections of segment endpoints relative to (cx, cy) along unit vector (ux, uy)
    const t1 = (s.x1 - cx) * ux + (s.y1 - cy) * uy;
    const t2 = (s.x2 - cx) * ux + (s.y2 - cy) * uy;
    const minT = Math.min(t1, t2);
    const maxT = Math.max(t1, t2);
    if (maxT < -reach || minT > reach) continue;

    let angle = Math.atan2(uy, ux);
    if (angle < 0) angle += Math.PI;
    const pos = maxT > r * 0.2;
    const neg = minT < -r * 0.2;

    const existing = candidateAngles.find(
      (a) => Math.abs(a.angle - angle) < 0.12 || Math.abs(Math.abs(a.angle - angle) - Math.PI) < 0.12,
    );
    if (existing) {
      if (pos) existing.pos = true;
      if (neg) existing.neg = true;
    } else {
      candidateAngles.push({ angle, pos, neg });
    }
  }

  for (let i = 0; i < candidateAngles.length; i++) {
    for (let j = i + 1; j < candidateAngles.length; j++) {
      const diff = Math.abs(candidateAngles[i].angle - candidateAngles[j].angle);
      if (Math.abs(diff - Math.PI / 2) < 0.14) {
        const arms =
          (candidateAngles[i].pos ? 1 : 0) +
          (candidateAngles[i].neg ? 1 : 0) +
          (candidateAngles[j].pos ? 1 : 0) +
          (candidateAngles[j].neg ? 1 : 0);
        if (arms >= 3) return true;
      }
    }
  }
  return false;
}

/**
 * Deterministic PDF vector geometry analyzer for mechanical CAD drawings.
 * Directly reads exact vector paths from PDF operator streams (resolution-independent,
 * works accurately even on tiny Ø2-Ø5mm holes on 600mm+ long parts).
 */
export async function analyzePdfVectorCenterlines(
  pdfBytes: Uint8Array,
): Promise<VectorCenterlineAnalysis> {
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const OPS = pdfjs.OPS;

    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(pdfBytes),
      useSystemFonts: true,
      disableFontFace: true,
    });
    const doc = await loadingTask.promise;

    try {
      const page = await doc.getPage(1);
      const vp = page.getViewport({ scale: 1 });
      const ops = await page.getOperatorList();

      // Extract text bounding boxes to avoid misclassifying circular text characters as holes
      const textBoxes: TextBox[] = [];
      try {
        const textContent = await page.getTextContent();
        for (const item of textContent.items as any[]) {
          if (!item || typeof item.str !== 'string' || !item.str.trim()) continue;
          const tr = item.transform as number[] | undefined;
          if (!tr || tr.length < 6) continue;
          const x = tr[4];
          const y = tr[5];
          const w = Math.max(Math.abs(item.width || 0), Math.abs(tr[0] || 6));
          const h = Math.max(Math.abs(item.height || 0), Math.abs(tr[3] || 6));
          textBoxes.push({
            minX: x - 2,
            minY: y - 2,
            maxX: x + w + 2,
            maxY: y + h + 2,
          });
        }
      } catch {
        // Optional text exclusion
      }

      let ctm = [1, 0, 0, 1, 0, 0];
      const stack: number[][] = [];
      const segs: Segment2D[] = [];
      const rawCircles: Circle2D[] = [];

      for (let i = 0; i < ops.fnArray.length; i++) {
        const fn = ops.fnArray[i];
        const args = ops.argsArray[i];

        if (fn === OPS.save) {
          stack.push([...ctm]);
        } else if (fn === OPS.restore) {
          ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
        } else if (fn === OPS.transform) {
          ctm = mulMatrix(ctm, args);
        } else if (fn === OPS.constructPath) {
          const buf = args?.[1]?.[0];
          if (!buf || !buf.length) continue;

          const subpaths: Array<Array<[number, number]>> = [];
          let cur: Array<[number, number]> = [];
          let idx = 0;

          while (idx < buf.length) {
            const op = buf[idx++];
            if (op === 0) {
              // moveTo
              if (cur.length) subpaths.push(cur);
              cur = [transformPt(ctm, buf[idx++], buf[idx++])];
            } else if (op === 1) {
              // lineTo
              cur.push(transformPt(ctm, buf[idx++], buf[idx++]));
            } else if (op === 2) {
              // curveTo
              cur.push(
                transformPt(ctm, buf[idx++], buf[idx++]),
                transformPt(ctm, buf[idx++], buf[idx++]),
                transformPt(ctm, buf[idx++], buf[idx++]),
              );
            } else if (op === 3) {
              // quadraticCurveTo
              cur.push(
                transformPt(ctm, buf[idx++], buf[idx++]),
                transformPt(ctm, buf[idx++], buf[idx++]),
              );
            } else if (op === 4) {
              // closePath
              if (cur.length) cur.push(cur[0]);
            } else {
              break;
            }
          }
          if (cur.length) subpaths.push(cur);

          for (const sp of subpaths) {
            // Collect straight line segments (including straight edges of dowel pin 4-quadrant symbols)
            if (sp.length >= 2) {
              for (let j = 0; j < sp.length - 1; j++) {
                const x1 = sp[j][0];
                const y1 = sp[j][1];
                const x2 = sp[j + 1][0];
                const y2 = sp[j + 1][1];
                const adx = Math.abs(x2 - x1);
                const ady = Math.abs(y2 - y1);
                const len = Math.hypot(adx, ady);
                if (len >= 0.35 && (sp.length <= 5 || adx < 0.25 || ady < 0.25)) {
                  segs.push({ x1, y1, x2, y2 });
                }
              }
            }

            // Detect closed circular paths (holes); ellipses in 3D isometric views are rejected by aspect ratio
            if (sp.length >= 8) {
              const first = sp[0];
              const last = sp[sp.length - 1];
              let minX = Infinity;
              let maxX = -Infinity;
              let minY = Infinity;
              let maxY = -Infinity;
              for (const [x, y] of sp) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
              const w = maxX - minX;
              const h = maxY - minY;
              const maxDim = Math.max(w, h);
              const r = (w + h) / 4;
              const closedDist = Math.hypot(first[0] - last[0], first[1] - last[1]);

              if (
                r >= 0.8 &&
                r <= 48 &&
                maxDim > 0 &&
                Math.abs(w - h) / maxDim < 0.08 &&
                closedDist < r * 0.45
              ) {
                const cx = (minX + maxX) / 2;
                const cy = (minY + maxY) / 2;
                let radialErr = 0;
                for (const [x, y] of sp) {
                  radialErr += Math.abs(Math.hypot(x - cx, y - cy) - r) / r;
                }
                radialErr /= sp.length;
                if (radialErr < 0.08) {
                  const nx = (cx / vp.width) * 1000;
                  const ny = (1 - cy / vp.height) * 1000;
                  // Exclude outer frame margin, bottom-right title block, top-right revision table
                  const inTitleBlock = nx > 560 && ny > 730;
                  const inRevisionTable = nx > 740 && ny < 155;
                  const inMargin = nx < 35 || nx > 965 || ny < 35 || ny > 965;
                  if (!inTitleBlock && !inRevisionTable && !inMargin) {
                    rawCircles.push({ cx, cy, r, nx, ny });
                  }
                }
              }
            }
          }
        }
      }

      const isVectorPdf = segs.length >= 40;
      if (!isVectorPdf) {
        return {
          isVectorPdf: false,
          totalHolesDetected: 0,
          holesWithCenterline: 0,
          missingHoles: [],
        };
      }

      // Group concentric circles (tapped holes, counterbores, countersinks) into unique hole centers
      const uniqueHoles: Circle2D[] = [];
      for (const c of rawCircles) {
        const existing = uniqueHoles.find((h) => Math.hypot(h.cx - c.cx, h.cy - c.cy) < 1.1);
        if (existing) {
          existing.r = Math.max(existing.r, c.r);
        } else {
          uniqueHoles.push({ ...c });
        }
      }

      let totalHolesDetected = 0;
      let holesWithCenterline = 0;
      const missingHoles: VectorCenterlineAnalysis['missingHoles'] = [];

      for (const h of uniqueHoles) {
        // Skip small circles located right inside a text glyph box (e.g. stroked O / 0 / Ø)
        if (h.r <= 3.6) {
          const insideText = textBoxes.some(
            (tb) => h.cx >= tb.minX && h.cx <= tb.maxX && h.cy >= tb.minY && h.cy <= tb.maxY,
          );
          if (insideText) continue;
        }

        const tol = Math.max(0.9, h.r * 0.25);
        const reach = Math.max(h.r * 3.0, 18);
        const armMin = Math.max(0.2, h.r * 0.15);

        let hasLeft = false;
        let hasRight = false;
        let hasUp = false;
        let hasDown = false;
        let hasDiagSlash = false;

        for (const s of segs) {
          const dx = s.x2 - s.x1;
          const dy = s.y2 - s.y1;
          const adx = Math.abs(dx);
          const ady = Math.abs(dy);
          const len = Math.hypot(dx, dy);
          if (len < 0.35) continue;

          // Exclude "Ø" diameter symbol (small circle with a diagonal slash crossing center)
          if (h.r <= 5.0 && adx > 0.5 && ady > 0.5) {
            const mx = (s.x1 + s.x2) / 2;
            const my = (s.y1 + s.y2) / 2;
            if (Math.hypot(mx - h.cx, my - h.cy) < h.r * 0.65 && len > h.r * 1.7 && len < h.r * 5.5) {
              hasDiagSlash = true;
            }
          }

          // Horizontal centerline segment aligned with hole cy
          if (ady <= 0.65 && Math.abs((s.y1 + s.y2) / 2 - h.cy) <= tol) {
            const minX = Math.min(s.x1, s.x2);
            const maxX = Math.max(s.x1, s.x2);
            if (maxX >= h.cx - reach && minX <= h.cx + reach) {
              if (minX < h.cx - armMin && maxX >= h.cx - Math.max(h.r * 2.0, 10)) hasLeft = true;
              if (maxX > h.cx + armMin && minX <= h.cx + Math.max(h.r * 2.0, 10)) hasRight = true;
            }
          }

          // Vertical centerline segment aligned with hole cx
          if (adx <= 0.65 && Math.abs((s.x1 + s.x2) / 2 - h.cx) <= tol) {
            const minY = Math.min(s.y1, s.y2);
            const maxY = Math.max(s.y1, s.y2);
            if (maxY >= h.cy - reach && minY <= h.cy + reach) {
              if (minY < h.cy - armMin && maxY >= h.cy - Math.max(h.r * 2.0, 10)) hasDown = true;
              if (maxY > h.cy + armMin && minY <= h.cy + Math.max(h.r * 2.0, 10)) hasUp = true;
            }
          }
        }

        if (hasDiagSlash) continue;

        totalHolesDetected++;
        const armCount =
          (hasLeft ? 1 : 0) + (hasRight ? 1 : 0) + (hasUp ? 1 : 0) + (hasDown ? 1 : 0);

        // True crosshair has 3-4 arms (or rotated perpendicular crosshair);
        // Single dimension line = 1 arm, X+Y dimension lines = at most 2 arms -> caught as missing!
        const hasCenterline = armCount >= 3 || hasRotatedCrosshair(h.cx, h.cy, h.r, segs);

        if (hasCenterline) {
          holesWithCenterline++;
        } else {
          const padX = Math.max(18, Math.round(((h.r * 2.8) / vp.width) * 1000));
          const padY = Math.max(18, Math.round(((h.r * 2.8) / vp.height) * 1000));
          const cxNorm = Math.round(h.nx);
          const cyNorm = Math.round(h.ny);
          const box: BoundingBox2D = [
            Math.max(0, cyNorm - padY),
            Math.max(0, cxNorm - padX),
            Math.min(1000, cyNorm + padY),
            Math.min(1000, cxNorm + padX),
          ];
          missingHoles.push({
            cxNorm,
            cyNorm,
            radiusPt: Number(h.r.toFixed(1)),
            arms: `${hasLeft ? 'L' : ''}${hasRight ? 'R' : ''}${hasUp ? 'U' : ''}${hasDown ? 'D' : ''}`,
            box,
          });
        }
      }

      return {
        isVectorPdf: true,
        totalHolesDetected,
        holesWithCenterline,
        missingHoles,
      };
    } finally {
      await loadingTask.destroy();
    }
  } catch (err) {
    console.warn('[pdfVectorCenterline] Vector parsing fallback:', err);
    return {
      isVectorPdf: false,
      totalHolesDetected: 0,
      holesWithCenterline: 0,
      missingHoles: [],
    };
  }
}
