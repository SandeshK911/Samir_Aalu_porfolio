# Cuts source-images/samir-anime.png into the character rig layers (source-images/anime/*.png).
# Usage: powershell -ExecutionPolicy Bypass -File scripts/cut-rig-layers.ps1 -src source-images/samir-anime.png -out source-images/anime
# Then run: npm run images
param([string]$src, [string]$out)
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class Rig {
  static int W, H; static byte[] P;
  static void Load(string f) {
    var b = new Bitmap(f); W = b.Width; H = b.Height;
    var d = b.LockBits(new Rectangle(0,0,W,H), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    P = new byte[W*H*4]; Marshal.Copy(d.Scan0, P, 0, P.Length); b.UnlockBits(d); b.Dispose();
  }
  static void Save(byte[] px, int w, int h, string f) {
    var b = new Bitmap(w, h, PixelFormat.Format32bppArgb);
    var d = b.LockBits(new Rectangle(0,0,w,h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
    Marshal.Copy(px, 0, d.Scan0, px.Length); b.UnlockBits(d); b.Save(f, ImageFormat.Png); b.Dispose();
  }
  static int I(int x, int y) { return (y*W + x)*4; }
  static double Lum(byte[] p, int i) { return 0.299*p[i+2] + 0.587*p[i+1] + 0.114*p[i]; }
  static double Clamp(double v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  /** Average of skin-coloured pixels in rows y0..y1, columns x-14..x+14 (skips hairs and lines). */
  static double[] SkinAvg(int x, int y0, int y1) {
    double[] s = new double[3]; int n = 0;
    for (int y = y0; y <= y1; y++) for (int xx = x - 14; xx <= x + 14; xx++) {
      int i = I(xx, y);
      int r = P[i+2], g = P[i+1], b = P[i];
      if (Lum(P, i) < 165 || r - b < 60 || r < 215) continue;
      s[0] += P[i]; s[1] += P[i+1]; s[2] += P[i+2]; n++;
    }
    if (n < 6) return null;
    for (int c = 0; c < 3; c++) s[c] /= n;
    return s;
  }

  // neck polygon (between the shirt collar lines), with a narrower stem above the collar
  static bool InNeck(int x, int y, int pad) {
    double l, r;
    if (y < 740) { l = 470; r = 786; }
    else { l = 452 + 0.955*(y-740); r = 802 - 1.06*(y-745); }
    return x >= l + pad && x <= r - pad;
  }

  public static string Make(string src, string outDir) {
    Load(src);
    var log = new System.Text.StringBuilder();
    Func<int,int,string> S = (x,y) => { int i = I(x,y); return string.Format("#{0:x2}{1:x2}{2:x2}", P[i+2], P[i+1], P[i]); };
    log.AppendFormat("scleraL {0} {1} scleraR {2} {3} lidL {4} lidR {5} skin {6} neck {7}\n",
      S(495,447), S(546,449), S(684,442), S(737,443), S(520,423), S(705,419), S(600,330), S(620,835));

    // ---------- BODY: everything below the head; neck extended under the chin ----------
    var body = (byte[])P.Clone();
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
      int i = I(x,y);
      bool neckZone = y >= 640 && y < 812 && InNeck(x, y, 0);
      if (neckZone) {
        // paint with the shaded neck colour of this column (sampled under the chin)
        int sx = Math.Max(548, Math.Min(702, x));
        int si = I(sx, 838);
        body[i] = P[si]; body[i+1] = P[si+1]; body[i+2] = P[si+2]; body[i+3] = 255;
        if (y >= 790) { // blend back into the real neck pixels
          double f = (y - 790) / 22.0;
          for (int c = 0; c < 3; c++) body[i+c] = (byte)(body[i+c]*(1-f) + P[i+c]*f);
        }
      } else if (y < 738) {
        body[i] = body[i+1] = body[i+2] = body[i+3] = 0;
      }
    }
    Save(body, W, H, outDir + "\\anime-body.png");

    // ---------- HEAD: crop, fade out down the neck, brows painted out ----------
    int hx = 250, hy = 20, hw = 720, hh = 860;
    var head = new byte[hw*hh*4];
    for (int y = 0; y < hh; y++) for (int x = 0; x < hw; x++) {
      int gx = x + hx, gy = y + hy, i = I(gx, gy), o = (y*hw + x)*4;
      double a;
      bool whiteish = Math.Min(P[i], Math.Min(P[i+1], P[i+2])) > 196;
      if (gy < 738) a = (gy > 690 && whiteish) ? 0 : 1;
      else if (InNeck(gx, gy, 2)) a = gy <= 800 ? 1 : Clamp(1 - (gy - 800) / 55.0);
      else a = 0;
      head[o] = P[i]; head[o+1] = P[i+1]; head[o+2] = P[i+2]; head[o+3] = (byte)(P[i+3]*a);
    }

    // brows: [x0, x1, top, bottom, bottomTail, tailX, tailIsLeft]
    int[][] brows = { new[]{426, 598, 366, 424, 434, 462, 1}, new[]{602, 800, 352, 419, 429, 768, 0} };
    string[] names = { "anime-brow-l.png", "anime-brow-r.png" };
    for (int b = 0; b < 2; b++) {
      var B = brows[b];
      int x0 = B[0], x1 = B[1], top = B[2];
      int maxBottom = Math.Max(B[3], B[4]);
      int bw = x1 - x0 + 1, bh = maxBottom - top + 1;
      var layer = new byte[bw*bh*4];
      // pass 1: brow coverage (darkness), per column bottom
      var mm = new double[bw*bh];
      var hairX = new bool[bw*bh];
      var bot = new int[bw];
      for (int x = x0; x <= x1; x++) {
        bool tail = B[6] == 1 ? x <= B[5] : x >= B[5];
        int bottom = tail ? B[4] : B[3];
        bot[x - x0] = bottom;
        for (int y = top; y <= bottom; y++) {
          // skip the side hair: only pixels past the first run of skin coming in from the hairline
          int skinStart;
          if (b == 0) { skinStart = 395; while (skinStart < x1 && Lum(P, I(skinStart, y)) < 150) skinStart++; if (x < skinStart + 2) { hairX[(y - top)*bw + (x - x0)] = true; continue; } }
          else { skinStart = 860; while (skinStart > x0 && Lum(P, I(skinStart, y)) < 150) skinStart--; if (x > skinStart - 2) { hairX[(y - top)*bw + (x - x0)] = true; continue; } }
          double m = Clamp((200 - Lum(P, I(x, y))) / 115.0);
          double edge = Math.Min(Math.Min(y - top, bottom - y), Math.Min(x - x0, x1 - x)) / 3.0;
          mm[(y - top)*bw + (x - x0)] = m * Clamp(edge);
        }
      }
      // pass 2: removal mask = coverage dilated (catches pale hairs and halos) and blurred
      var rem = new double[bw*bh];
      for (int y = 0; y < bh; y++) for (int x = 0; x < bw; x++) {
        double v = 0;
        for (int dy = -6; dy <= 6; dy++) for (int dx = -6; dx <= 6; dx++) {
          int xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) continue;
          if (dx*dx + dy*dy > 36) continue;
          v = Math.Max(v, mm[yy*bw + xx] > 0.3 ? 1 : 0);
        }
        rem[y*bw + x] = v;
      }
      var rem2 = new double[bw*bh];
      for (int y = 0; y < bh; y++) for (int x = 0; x < bw; x++) {
        double s = 0; int n = 0;
        for (int dy = -3; dy <= 3; dy++) for (int dx = -3; dx <= 3; dx++) {
          int xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) { n++; continue; }
          s += rem[yy*bw + xx]; n++;
        }
        rem2[y*bw + x] = s / n;
      }
      // pass 3: paint skin into the head layer, write the brow layer
      // diffusion fill: masked pixels relax to the average of their neighbours,
      // with the surrounding skin (original pixels) as the fixed boundary
      var inM = new bool[bw*bh];
      for (int x = x0; x <= x1; x++) for (int y = top; y <= bot[x - x0]; y++) {
        int k = (y - top)*bw + (x - x0);
        inM[k] = !hairX[k] && (rem[k] > 0 || rem2[k] > 0.01);
      }
      var F = new double[3][];
      double[] seed = SkinAvg((x0 + x1) / 2, top - 6, top - 2) ?? new double[]{140, 180, 250};
      for (int c = 0; c < 3; c++) F[c] = new double[bw*bh];
      for (int x = x0; x <= x1; x++) {
        int bottom = bot[x - x0];
        double[] ct = SkinAvg(x, top - 6, top - 2), cb = SkinAvg(x, bottom + 2, bottom + 6);
        if (ct == null) ct = cb ?? seed; if (cb == null) cb = ct;
        for (int y = top; y < top + bh; y++) {
          int k = (y - top)*bw + (x - x0);
          double t = Clamp((double)(y - top) / Math.Max(1, bottom - top));
          for (int c = 0; c < 3; c++)
            F[c][k] = inM[k] ? ct[c]*(1-t) + cb[c]*t : P[I(x, y) + c];
        }
      }
      int[] ddx = {1, -1, 0, 0}, ddy = {0, 0, 1, -1};
      for (int it = 0; it < 2500; it++) {
        for (int k = 0; k < bw*bh; k++) {
          if (!inM[k]) continue;
          int x = k % bw, y = k / bw;
          double s0 = 0, s1 = 0, s2 = 0; int n = 0;
          for (int q = 0; q < 4; q++) {
            int xx = x + ddx[q], yy = y + ddy[q];
            int gx = x0 + xx, gy = top + yy;
            if (xx >= 0 && yy >= 0 && xx < bw && yy < bh && inM[yy*bw + xx]) {
              int kk = yy*bw + xx; s0 += F[0][kk]; s1 += F[1][kk]; s2 += F[2][kk]; n++;
            } else {
              int gi = I(gx, gy);
              if (Lum(P, gi) < 110) continue; // hair or line: no influence
              s0 += P[gi]; s1 += P[gi+1]; s2 += P[gi+2]; n++;
            }
          }
          if (n == 0) continue;
          F[0][k] = s0 / n; F[1][k] = s1 / n; F[2][k] = s2 / n;
        }
      }
      for (int x = x0; x <= x1; x++) {
        int bottom = bot[x - x0];
        for (int y = top; y <= bottom; y++) {
          int i = I(x, y), k = (y - top)*bw + (x - x0);
          double mi = inM[k] ? Clamp(rem2[k] * 1.6) : 0;
          int ho = ((y - hy)*hw + (x - hx))*4;
          for (int c = 0; c < 3; c++) head[ho+c] = (byte)(P[i+c]*(1-mi) + F[c][k]*mi);
          int lo = k*4;
          layer[lo] = 18; layer[lo+1] = 20; layer[lo+2] = 28; layer[lo+3] = (byte)(mm[k]*255);
        }
      }
      Save(layer, bw, bh, outDir + "\\" + names[b]);
      log.AppendFormat("{0}: x {1} y {2} w {3} h {4}\n", names[b], x0, top, bw, bh);
    }
    Save(head, hw, hh, outDir + "\\anime-head.png");
    log.AppendFormat("head: x {0} y {1} w {2} h {3}\n", hx, hy, hw, hh);

    // ---------- MOUTH: feathered ellipse crop ----------
    int mx = 500, my = 560, mw = 230, mh = 122; double mcx = 615, mcy = 622, rx = 115, ry = 58;
    var mouth = new byte[mw*mh*4];
    for (int y = 0; y < mh; y++) for (int x = 0; x < mw; x++) {
      int gx = x + mx, gy = y + my, i = I(gx, gy), o = (y*mw + x)*4;
      double r = Math.Sqrt(Math.Pow((gx - mcx)/rx, 2) + Math.Pow((gy - mcy)/ry, 2));
      double a = Clamp((1 - r) / 0.3);
      mouth[o] = P[i]; mouth[o+1] = P[i+1]; mouth[o+2] = P[i+2]; mouth[o+3] = (byte)(255*a);
    }
    Save(mouth, mw, mh, outDir + "\\anime-mouth.png");
    log.AppendFormat("mouth: x {0} y {1} w {2} h {3}\n", mx, my, mw, mh);
    return log.ToString();
  }
}
"@
[Rig]::Make($src, $out)
