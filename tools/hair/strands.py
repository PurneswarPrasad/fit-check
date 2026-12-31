# Draws the picture of strands shared by both "Middle-part curtains" hairstyles: eight different ribbons side by side, roots at the top.
import os, numpy as np
from PIL import Image
rng = np.random.default_rng(5); S = 1024; N = 8; W = S // N; K = 2
lum = np.zeros((S * K, S * K)); top = np.full((S * K, S * K), -1.0); al = np.zeros((S * K, S * K)); ys = np.arange(S * K) / (S * K)
for c in range(N):
    full = [1, .95, .85, 1, .8, .9, .7, .95][c]; x0 = c * W * K; waves = rng.uniform(0, 6.28, 3)
    clump = rng.uniform(.12, .88, 5)
    for i in range(int(230 * full)):
        u = rng.uniform(.06, .94); e = 1 - abs(2 * u - 1); near = clump[np.argmin(abs(clump - u))]
        length = np.clip((.80 + .17 * e + rng.normal(0, .08)), .5, .995); start = max(0, rng.normal(.02, .02))
        x = u + (near - u) * .3 * np.clip((ys - .45) / .55, 0, 1) ** 1.6 + .012 * np.sin(ys * 7 + waves[0] + u * 3) + .007 * np.sin(ys * 17 + rng.uniform(0, 6.28))
        w = rng.uniform(1.0, 2.6) * K * .75; bright = np.clip(rng.normal(.93, .17), .45, 1.12); z = rng.uniform()
        t = (ys - start) / (length - start); ok = (t > 0) & (t < 1); taper = np.clip((1 - t) / .22, 0, 1) ** .6 * np.clip(t / .02, .3, 1)
        b = bright * (.62 + .38 * np.clip(t / .22, 0, 1)) * (1 + .10 * np.exp(-((t - .33) / .12) ** 2)); a = min(1, .55 + e * 1.4)
        for r in np.nonzero(ok)[0]:
            cx = x0 + x[r] * W * K; h = w * taper[r] / 2 + .35; l, rr = int(max(x0, cx - h - 1)), int(min(x0 + W * K - 1, cx + h + 1)); px = np.arange(l, rr + 1); cov = np.clip(h - abs(px + .5 - cx) + .5, 0, 1); al[r, px] = np.maximum(al[r, px], cov * a)
            m = (cov > .4) & (z > top[r, px]); q = px[m]; top[r, q] = z; lum[r, q] = b[r] * (1 - .1 * (abs(q + .5 - cx) / (h + .01)))
def small(a): return a.reshape(S, K, S, K).mean((1, 3))
A = small(al); L = small(lum * (top >= 0)); C = small((top >= 0).astype(float)); L = np.where(C > 0, L / np.maximum(C, 1e-6), 0); have = C > .05
for _ in range(24):  # carry the colour outward so no dark fringe appears at the edges
    s = np.zeros_like(L); k = np.zeros_like(L)
    for d in ((0, 1), (0, -1), (1, 0), (-1, 0)): s += np.roll(L * have, d, (0, 1)); k += np.roll(have, d, (0, 1))
    new = (~have) & (k > 0); L[new] = s[new] / k[new]; have |= new
L[~have] = .5; g = (np.clip(L, 0, 1) * 255).astype('uint8'); Image.fromarray(np.dstack([g, g, g, (np.clip(A, 0, 1) * 255).astype('uint8')]), 'RGBA').save(os.path.join(os.path.dirname(__file__), '../../public/data/hair_curtains.webp'), quality=88, exact=True)
