// Keeps long hair on the outside of the back and of whatever is worn. No drawing in here. Units: metres, the figure facing +z.
const ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const CELL = 0.0125, WIDE = 0.22, GAP = 0.006, RISE = 0.16; // GAP: room between the cloth and the hair nearest it. RISE: how far above the nape hair may start to lean out

// hair: its points as posed, changed in place. tris: how they join. under: the surfaces it may lie on, each a list of points and of triangles or squares (`side` corners each). top: height of the nape. middle: depth of the spine's front.
export function hang(hair, under, { top, middle }) {
  let low = top; for (let v = 0; v < hair.length; v += 3) if (hair[v + 1] < low) low = hair[v + 1];
  if (top - low < 0.04) return hair;
  const nx = Math.ceil(2 * WIDE / CELL) + 1, ny = Math.ceil((top + RISE - low) / CELL) + 3, back = new Float32Array(nx * ny).fill(9), y0 = top + RISE, col = x => Math.round((x + WIDE) / CELL), row = y => Math.round((y0 - y) / CELL);
  // how far back the body and clothes reach, seen from behind
  const dot = (x, y, z) => { if (y > top) return; const i = col(x), j = row(y); if (z < middle && i >= 0 && i < nx && j >= 0 && j < ny && z < back[j * nx + i]) back[j * nx + i] = z; };
  for (const { p, faces, side } of under) for (let f = 0; f < faces.length; f += side) {
    const c = []; let near = false; for (let k = 0; k < side; k++) { const v = faces[f + k] * 3; c.push([p[v], p[v + 1], p[v + 2]]); if (Math.abs(p[v]) < WIDE && p[v + 1] > low - CELL && p[v + 1] < y0 + CELL && p[v + 2] < middle) near = true; } if (!near) continue;
    const n = Math.min(12, Math.ceil(Math.max(...c.map((q, k) => { const r = c[(k + 1) % side]; return Math.hypot(q[0] - r[0], q[1] - r[1]); })) / CELL * 1.2) || 1);
    for (let a = 0; a <= n; a++) for (let b = 0; b <= n; b++) {
      const s = a / n, t = b / n; if (side === 3 && s + t > 1) continue; const w = side === 3 ? [1 - s - t, s, t] : [(1 - s) * (1 - t), s * (1 - t), s * t, (1 - s) * t], q = [0, 0, 0]; for (let k = 0; k < side; k++) for (let m = 0; m < 3; m++) q[m] += c[k][m] * w[k]; dot(...q);
    }
  }
  // how far the hair in each place has to move for its innermost strand to clear that
  let push = new Float32Array(nx * ny);
  for (let v = 0; v < hair.length; v += 3) { const i = col(hair[v]), j = row(hair[v + 1]); if (hair[v + 2] > middle || i < 0 || i >= nx || j < 0 || j >= ny) continue; const need = hair[v + 2] - back[j * nx + i] + GAP; if (need > push[j * nx + i] && back[j * nx + i] < 9) push[j * nx + i] = Math.min(0.14, need); }
  // neighbours move along, and hair pushed out higher up hangs straight down from there
  const over = (f, r) => { const q = new Float32Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let m = 0, w = 0, top = 0; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const u = i + a, t = j + b; if (u < 0 || u >= nx || t < 0 || t >= ny) continue; const g = push[t * nx + u]; top = Math.max(top, g); m += g; w++; } q[j * nx + i] = f ? top : m / w; } push = q; };
  over(true, 3); for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) push[j * nx + i] = Math.max(push[j * nx + i], push[(j - 1) * nx + i] * 0.985);
  for (let j = ny - 2; j >= 0; j--) for (let i = 0; i < nx; i++) push[j * nx + i] = Math.max(push[j * nx + i], push[(j + 1) * nx + i] - CELL * 0.3); // and it leans out gently from above, without a kink
  over(false, 2); over(false, 2);
  for (let v = 0; v < hair.length; v += 3) {
    const x = (hair[v] + WIDE) / CELL, y = (y0 - hair[v + 1]) / CELL, i = Math.floor(x), j = Math.floor(y); if (i < 0 || i >= nx - 1 || j < 0 || j >= ny - 1) continue;
    const a = x - i, b = y - j, g = k => push[k] * (1 - a) + push[k + 1] * a, d = g(j * nx + i) * (1 - b) + g((j + 1) * nx + i) * b;
    hair[v + 2] -= d * ease((y0 - hair[v + 1]) / 0.05) * ease((middle - hair[v + 2]) / 0.03);
  }
  return hair;
}
